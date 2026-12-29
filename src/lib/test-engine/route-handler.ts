import { needsConsent, needsVerification } from "./policy";
import {
  type CaptchaVerificationResult,
  verifyTurnstileToken,
} from "@/lib/security/captcha";
import { checkSameOriginRequest } from "@/lib/security/origin-guard";
import {
  checkCostlyRateLimitByIp,
  checkRateLimitByIp,
  extractClientIp,
  type RateLimitResult,
} from "@/lib/security/rate-limit";
import { createSupabaseAnonClient } from "@/lib/supabase/client";
import { getProviderWithCapabilitiesBySlug } from "@/lib/supabase/queries";
import type { Capability, Provider } from "@/lib/supabase/types";
import {
  type EngineAssetInput,
  executeCapabilityTest,
  hasConfirmedEndpoint,
  isPhase4CapabilityEnabled,
  testRequestSchema,
} from "./engine";

const MAX_REQUEST_BODY_BYTES = 16 * 1024; // Client body stays capped at 16 KB

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
};

export interface TestRouteDeps {
  checkRateLimit?: (ip: string) => Promise<RateLimitResult>;
  checkCostlyRateLimit?: (ip: string) => Promise<RateLimitResult>;
  verifyCaptcha?: (options: {
    token?: string | null;
    ip: string;
  }) => Promise<CaptchaVerificationResult>;
  loadCatalogBySlug?: (
    slug: string,
  ) => Promise<{ provider: Provider; capabilities: Capability[] } | null>;
  loadAsset?: (
    assetType: "image" | "audio" | "video",
  ) => Promise<EngineAssetInput>;
  extraSecrets?: string[];
  fetchFn?: typeof fetch;
  allowTestLocalhostHttp?: boolean;
}

async function defaultLoadCatalogBySlug(slug: string) {
  const client = createSupabaseAnonClient();
  return getProviderWithCapabilitiesBySlug(client, slug);
}

export async function handleTestPost(
  request: Request,
  deps: TestRouteDeps = {},
): Promise<Response> {
  try {
    const originCheck = checkSameOriginRequest(request);
    if (!originCheck.allowed) {
      return Response.json(
        { error: originCheck.reason ?? "Cross-origin requests are not allowed." },
        { status: 403, headers: NO_STORE_HEADERS },
      );
    }

    const rateLimiter = deps.checkRateLimit ?? checkRateLimitByIp;
    const directIp = (request as { ip?: string }).ip ?? null;
    const ip = extractClientIp(request.headers, directIp);
    const rateLimit = await rateLimiter(ip);

    const rateHeaders: Record<string, string> = {
      ...NO_STORE_HEADERS,
      "X-RateLimit-Limit": String(rateLimit.limit),
      "X-RateLimit-Remaining": String(rateLimit.remaining),
    };

    if (!rateLimit.allowed) {
      return Response.json(
        {
          error: "Rate limit exceeded. Try again later.",
          retryAfterSeconds: rateLimit.retryAfterSeconds,
          backend: rateLimit.backend,
        },
        {
          status: 429,
          headers: {
            ...rateHeaders,
            "Retry-After": String(Math.max(1, rateLimit.retryAfterSeconds)),
          },
        },
      );
    }

    const contentLengthHeader = request.headers.get("content-length");
    if (contentLengthHeader) {
      const parsedLength = Number.parseInt(contentLengthHeader, 10);
      if (!Number.isNaN(parsedLength) && parsedLength > MAX_REQUEST_BODY_BYTES) {
        return Response.json(
          { error: "Request body exceeds maximum allowed size." },
          { status: 413, headers: rateHeaders },
        );
      }
    }

    const rawBodyText = await request.text();
    if (Buffer.byteLength(rawBodyText, "utf8") > MAX_REQUEST_BODY_BYTES) {
      return Response.json(
        { error: "Request body exceeds maximum allowed size." },
        { status: 413, headers: rateHeaders },
      );
    }

    let rawJson: unknown;
    try {
      rawJson = JSON.parse(rawBodyText) as unknown;
    } catch {
      return Response.json(
        { error: "Malformed JSON request body." },
        { status: 400, headers: rateHeaders },
      );
    }

    const parsed = testRequestSchema.safeParse(rawJson);
    if (!parsed.success) {
      const invalidFields = Array.from(
        new Set(
          parsed.error.issues.map((issue) =>
            issue.path.length > 0 ? issue.path.join(".") : "body",
          ),
        ),
      ).join(", ");
      return Response.json(
        {
          error: `Invalid request parameters (${invalidFields || "body"}). Client-supplied URLs and unsupported fields are rejected.`,
        },
        { status: 400, headers: rateHeaders },
      );
    }

    const loadCatalog = deps.loadCatalogBySlug ?? defaultLoadCatalogBySlug;
    const catalog = await loadCatalog(parsed.data.providerSlug);
    if (!catalog) {
      return Response.json(
        { error: "Provider not found." },
        { status: 404, headers: rateHeaders },
      );
    }

    const capability = catalog.capabilities.find(
      (cap) => cap.key === parsed.data.capabilityKey,
    );
    if (!capability) {
      return Response.json(
        { error: "Capability not found for this provider." },
        { status: 404, headers: rateHeaders },
      );
    }

    if (!isPhase4CapabilityEnabled(capability)) {
      return Response.json(
        { error: "This capability is not enabled." },
        { status: 400, headers: rateHeaders },
      );
    }

    if (!hasConfirmedEndpoint(capability)) {
      return Response.json(
        {
          error:
            capability.confirmation_note ??
            "This endpoint needs confirmation before testing.",
        },
        { status: 400, headers: rateHeaders },
      );
    }

    let captchaMode: "enforced" | "dev-bypass" | null = null;
    if (needsConsent(capability) && !parsed.data.costConfirmed) {
      return Response.json({ error: "Confirm possible charges for this test before running." },
        { status: 400, headers: rateHeaders });
    }
    if (needsVerification(capability)) {
      const costlyLimiter = deps.checkCostlyRateLimit ?? checkCostlyRateLimitByIp;
      const costlyLimit = await costlyLimiter(ip);
      if (!costlyLimit.allowed) {
        if (costlyLimit.unavailable) {
          return Response.json(
            {
              error:
                costlyLimit.unavailableReason ??
                "Costly tests are temporarily unavailable in fail-closed production mode.",
            },
            { status: 503, headers: NO_STORE_HEADERS },
          );
        }
        return Response.json(
          {
            error:
              "Costly test rate limit exceeded (max 5 costly tests per hour per IP).",
            retryAfterSeconds: costlyLimit.retryAfterSeconds,
            backend: costlyLimit.backend,
          },
          {
            status: 429,
            headers: {
              ...NO_STORE_HEADERS,
              "X-RateLimit-Limit": String(costlyLimit.limit),
              "X-RateLimit-Remaining": String(costlyLimit.remaining),
              "Retry-After": String(Math.max(1, costlyLimit.retryAfterSeconds)),
            },
          },
        );
      }

      const captchaVerifier =
        deps.verifyCaptcha ??
        ((opts) => verifyTurnstileToken({ ...opts, fetchFn: deps.fetchFn }));
      const captchaResult = await captchaVerifier({
        token: parsed.data.captchaToken,
        ip,
      });
      captchaMode = captchaResult.mode;
      if (!captchaResult.ok) {
        return Response.json(
          {
            error:
              captchaResult.reason ??
              "CAPTCHA verification is required before running costly tests.",
          },
          {
            status: captchaResult.unavailable ? 503 : 400,
            headers: rateHeaders,
          },
        );
      }
    }

    let loadedAsset: EngineAssetInput | null = null;
    if (capability.asset_type) {
      if (
        capability.asset_type !== "image" &&
        capability.asset_type !== "audio" &&
        capability.asset_type !== "video"
      ) {
        return Response.json(
          {
            error: `Asset type "${capability.asset_type}" is not supported.`,
          },
          { status: 400, headers: rateHeaders },
        );
      }
      if (!deps.loadAsset) {
        return Response.json(
          { error: "Server asset loader is unavailable." },
          { status: 500, headers: rateHeaders },
        );
      }
      try {
        loadedAsset = await deps.loadAsset(capability.asset_type);
      } catch {
        return Response.json(
          { error: "Required test asset could not be loaded." },
          { status: 500, headers: rateHeaders },
        );
      }
    }

    const listModelsCapability =
      catalog.capabilities.find((cap) => cap.key === "list_models" && !needsConsent(cap)) ?? null;

    const result = await executeCapabilityTest({
      provider: catalog.provider,
      capability,
      listModelsCapability,
      asset: loadedAsset,
      apiKey: parsed.data.apiKey,
      extraSecrets: deps.extraSecrets,
      prompt: parsed.data.prompt,
      model: parsed.data.model,
      fetchFn: deps.fetchFn,
      allowTestLocalhostHttp: deps.allowTestLocalhostHttp,
      allowedOrigins: [catalog.provider.base_url],
      allowedHosts: catalog.provider.allowed_hosts,
    });

    return Response.json(
      {
        ...result,
        captchaMode,
      },
      { status: 200, headers: rateHeaders },
    );
  } catch {
    return Response.json(
      { error: "Internal server error." },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
}

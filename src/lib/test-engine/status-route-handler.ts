import { checkSameOriginRequest } from "@/lib/security/origin-guard";
import {
  checkRateLimitByIp,
  extractClientIp,
  type RateLimitResult,
} from "@/lib/security/rate-limit";
import { createSupabaseAnonClient } from "@/lib/supabase/client";
import { getProviderWithCapabilitiesBySlug } from "@/lib/supabase/queries";
import type { Capability, Provider } from "@/lib/supabase/types";
import { executeJobPoll, pollRequestSchema, validateJobId } from "./engine";

const MAX_POLL_BODY_BYTES = 8 * 1024;

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
};

export interface PollRouteDeps {
  checkRateLimit?: (ip: string) => Promise<RateLimitResult>;
  loadCatalogBySlug?: (
    slug: string,
  ) => Promise<{ provider: Provider; capabilities: Capability[] } | null>;
  extraSecrets?: string[];
  fetchFn?: typeof fetch;
  allowTestLocalhostHttp?: boolean;
}

async function defaultLoadCatalogBySlug(slug: string) {
  const client = createSupabaseAnonClient();
  return getProviderWithCapabilitiesBySlug(client, slug);
}

export async function handlePollStatusPost(
  request: Request,
  deps: PollRouteDeps = {},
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

    const rawBodyText = await request.text();
    if (Buffer.byteLength(rawBodyText, "utf8") > MAX_POLL_BODY_BYTES) {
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

    const parsed = pollRequestSchema.safeParse(rawJson);
    if (!parsed.success) {
      return Response.json(
        {
          error:
            "Invalid poll request parameters. Client-supplied URLs are rejected.",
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
    if (!capability || !capability.async_job || !capability.poll_path) {
      return Response.json(
        { error: "Capability does not support async status polling." },
        { status: 400, headers: rateHeaders },
      );
    }

    try {
      validateJobId(parsed.data.jobId, capability.job_id_pattern);
    } catch {
      return Response.json(
        { error: "Invalid job identifier format." },
        { status: 400, headers: rateHeaders },
      );
    }

    const result = await executeJobPoll({
      provider: catalog.provider,
      capability,
      apiKey: parsed.data.apiKey,
      jobId: parsed.data.jobId,
      extraSecrets: deps.extraSecrets,
      fetchFn: deps.fetchFn,
      allowTestLocalhostHttp: deps.allowTestLocalhostHttp,
      allowedOrigins: [catalog.provider.base_url],
      allowedHosts: catalog.provider.allowed_hosts,
    });

    return Response.json(result, { status: 200, headers: rateHeaders });
  } catch {
    return Response.json(
      { error: "Internal server error." },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
}

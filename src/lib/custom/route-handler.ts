import {
  type CaptchaVerificationResult,
  verifyTurnstileToken,
} from "@/lib/security/captcha";
import type { DnsLookupFn } from "@/lib/security/custom-ssrf";
import { checkSameOriginRequest } from "@/lib/security/origin-guard";
import {
  checkCustomRateLimitByIp,
  extractClientIp,
  type RateLimitResult,
} from "@/lib/security/rate-limit";
import { customRequestSchema, executeCustomRequest } from "./executor";

const MAX_INCOMING_JSON_BYTES = 100 * 1024; // 100 KB max wrapper JSON (64 KB body + fields)

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
};

export interface CustomRouteDeps {
  checkRateLimit?: (ip: string) => Promise<RateLimitResult>;
  verifyCaptcha?: (options: {
    token?: string | null;
    ip: string;
  }) => Promise<CaptchaVerificationResult>;
  dnsLookup?: DnsLookupFn;
  allowTestLocalhostHttp?: boolean;
}

export async function handleCustomPost(
  request: Request,
  deps: CustomRouteDeps = {},
): Promise<Response> {

  try {
    const originCheck = checkSameOriginRequest(request);
    if (!originCheck.allowed) {
      return Response.json(
        { error: originCheck.reason ?? "Cross-origin requests are not allowed." },
        { status: 403, headers: NO_STORE_HEADERS },
      );
    }

    const rateLimiter = deps.checkRateLimit ?? checkCustomRateLimitByIp;
    const directIp = (request as { ip?: string }).ip ?? null;
    const ip = extractClientIp(request.headers, directIp);
    const rateLimit = await rateLimiter(ip);

    const rateHeaders: Record<string, string> = {
      ...NO_STORE_HEADERS,
      "X-RateLimit-Limit": String(rateLimit.limit),
      "X-RateLimit-Remaining": String(rateLimit.remaining),
    };

    if (!rateLimit.allowed) {
      if (rateLimit.unavailable) {
        return Response.json(
          {
            error:
              rateLimit.unavailableReason ??
              "Custom API mode is unavailable in fail-closed production mode.",
          },
          { status: 503, headers: NO_STORE_HEADERS },
        );
      }
      return Response.json(
        {
          error:
            "Custom request rate limit exceeded (max 10 requests per 10 minutes per IP).",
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
    if (Buffer.byteLength(rawBodyText, "utf8") > MAX_INCOMING_JSON_BYTES) {
      return Response.json(
        { error: "Request payload exceeds maximum allowed size." },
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

    const parsed = customRequestSchema.safeParse(rawJson);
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
          error: `Invalid custom request fields (${invalidFields || "body"}).`,
        },
        { status: 400, headers: rateHeaders },
      );
    }

    if (!parsed.data.costConfirmed) {
      return Response.json({ error: "Confirm the destination and possible charges." },
        { status: 400, headers: rateHeaders });
    }

    const captchaVerifier =
      deps.verifyCaptcha ?? ((opts) => verifyTurnstileToken(opts));
    const captchaResult = await captchaVerifier({
      token: parsed.data.captchaToken,
      ip,
    });
    if (!captchaResult.ok) {
      return Response.json(
        {
          error:
            captchaResult.reason ??
            "CAPTCHA verification is required for custom API requests.",
        },
        {
          status: captchaResult.unavailable ? 503 : 400,
          headers: rateHeaders,
        },
      );
    }

    const result = await executeCustomRequest({
      input: parsed.data,
      dnsLookup: deps.dnsLookup,
      allowTestLocalhostHttp: deps.allowTestLocalhostHttp,
    });

    return Response.json(
      {
        ...result,
        captchaMode: captchaResult.mode,
      },
      { status: 200, headers: rateHeaders },
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "";
    const isPolicyRejection =
      /HTTPS|SSRF|port|credentials|blocked|header|DNS|Multipart|Invalid URL|disallowed|private|reserved|64 KB|empty|whitespace|hostname is missing|did not resolve/i.test(
        message,
      );
    return Response.json(
      { error: isPolicyRejection ? "Request rejected. Check HTTPS, port 443, DNS, headers and body size." : "Custom request failed." },
      { status: isPolicyRejection ? 400 : 500, headers: NO_STORE_HEADERS },
    );
  }
}

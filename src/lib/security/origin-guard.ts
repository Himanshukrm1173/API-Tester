const HOST_HEADER_PATTERN = /^[a-zA-Z0-9.-]+(:\d{1,5})?$/;

export interface SameOriginResult {
  allowed: boolean;
  reason?: string;
}

function parseOriginHeader(raw: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.toLowerCase() === "null") {
    return "null";
  }
  try {
    return new URL(trimmed).origin;
  } catch {
    return "invalid";
  }
}

function getExpectedOrigins(request: Request): Set<string> {
  const origins = new Set<string>();

  try {
    origins.add(new URL(request.url).origin);
  } catch {
    // Ignore invalid request.url fallback
  }

  const forwardedProtoRaw = request.headers
    .get("x-forwarded-proto")
    ?.split(",")[0]
    ?.trim()
    .toLowerCase();
  const forwardedProto =
    forwardedProtoRaw === "http" || forwardedProtoRaw === "https"
      ? forwardedProtoRaw
      : undefined;

  const hostCandidates = [
    request.headers.get("x-forwarded-host")?.split(",")[0]?.trim(),
    request.headers.get("host")?.trim(),
  ];

  for (const host of hostCandidates) {
    if (!host || !HOST_HEADER_PATTERN.test(host)) continue;

    if (forwardedProto) {
      origins.add(`${forwardedProto}://${host}`);
    } else {
      origins.add(`https://${host}`);
      origins.add(`http://${host}`);
    }
  }

  return origins;
}

/**
 * Enforces same-origin requests on mutating API routes by validating
 * browser-managed `Sec-Fetch-Site` and `Origin` (or fallback `Referer`)
 * against the server's expected origins.
 */
export function checkSameOriginRequest(request: Request): SameOriginResult {
  const secFetchSite = request.headers
    .get("sec-fetch-site")
    ?.trim()
    .toLowerCase();

  if (secFetchSite && secFetchSite !== "same-origin") {
    return {
      allowed: false,
      reason: "Cross-site requests are rejected by same-origin policy.",
    };
  }

  const expectedOrigins = getExpectedOrigins(request);
  const rawOrigin = request.headers.get("origin");
  if (rawOrigin !== null) {
    const parsedOrigin = parseOriginHeader(rawOrigin);
    if (
      !parsedOrigin ||
      parsedOrigin === "null" ||
      parsedOrigin === "invalid" ||
      !expectedOrigins.has(parsedOrigin)
    ) {
      return {
        allowed: false,
        reason: "Origin header is not same-origin.",
      };
    }
    return { allowed: true };
  }

  const rawReferer = request.headers.get("referer");
  if (rawReferer !== null) {
    const parsedReferer = parseOriginHeader(rawReferer);
    if (
      !parsedReferer ||
      parsedReferer === "null" ||
      parsedReferer === "invalid" ||
      !expectedOrigins.has(parsedReferer)
    ) {
      return {
        allowed: false,
        reason: "Referer header is not same-origin.",
      };
    }
  }

  return { allowed: true };
}

import net from "node:net";
import { isDisallowedIpv6 } from "./custom-ssrf";

export interface SafeUrlOptions {
  allowTestLocalhostHttp?: boolean;
  targetHostOverride?: string | null;
  allowedHosts?: string[];
}

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "metadata.google.internal",
  "metadata",
  "169.254.169.254",
]);

function isPrivateOrReservedIpv4(ip: string): boolean {
  const parts = ip.split(".").map((n) => Number.parseInt(n, 10));
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 0 && (parts[2] === 0 || parts[2] === 2)) return true;
  if (a === 192 && b === 168) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a === 198 && b === 51 && parts[2] === 100) return true;
  if (a === 203 && b === 0 && parts[2] === 113) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  if (a >= 224) return true; // multicast / reserved
  return false;
}

export function isDisallowedHost(
  hostname: string,
  options: SafeUrlOptions = {},
): boolean {
  const clean = hostname
    .toLowerCase()
    .replace(/^\[|\]$/g, "")
    .replace(/\.+$/, "");
  if (!clean) return true;

  if (options.allowTestLocalhostHttp && (clean === "127.0.0.1" || clean === "localhost" || clean === "::1")) {
    return false;
  }

  if (
    BLOCKED_HOSTNAMES.has(clean) ||
    clean.endsWith(".local") ||
    clean.endsWith(".internal") ||
    clean.endsWith(".localhost")
  ) {
    return true;
  }

  const ipType = net.isIP(clean);
  if (ipType === 4) return isPrivateOrReservedIpv4(clean);
  if (ipType === 6) return isDisallowedIpv6(clean);

  return false;
}

/**
 * Validates that providerBaseUrl is allowlisted and capabilityPath is a safe
 * relative path (never an absolute URL, scheme-relative URL, or path traversal).
 */
export function buildSafeProviderUrl(
  providerBaseUrl: string,
  capabilityPath: string,
  allowedOrigins: string[],
  options: SafeUrlOptions = {},
): URL {
  let base: URL;
  try {
    base = new URL(providerBaseUrl);
  } catch {
    throw new Error("Invalid provider base URL.");
  }

  const allowHttpLocal = Boolean(options.allowTestLocalhostHttp);
  if (base.protocol !== "https:" && !(allowHttpLocal && base.protocol === "http:")) {
    throw new Error("Provider base URL must use HTTPS.");
  }

  if (base.username || base.password) {
    throw new Error("Provider base URL must not contain credentials.");
  }

  if (isDisallowedHost(base.hostname, options)) {
    throw new Error("Provider host is blocked by SSRF policy.");
  }

  const allowedHostSet = new Set(
    (options.allowedHosts ?? []).map((h) => h.trim().toLowerCase()).filter(Boolean),
  );
  const normalizedAllowedOrigins = new Set(
    allowedOrigins.map((origin) => new URL(origin).origin),
  );

  let effectiveBase = base;
  if (options.targetHostOverride) {
    const cleanOverride = options.targetHostOverride.trim().toLowerCase();
    if (!/^[a-z0-9.-]+(:\d{1,5})?$/.test(cleanOverride)) {
      throw new Error("Invalid target host override.");
    }
    const overrideHostname = cleanOverride.split(":")[0] ?? "";
    if (!allowedHostSet.has(overrideHostname)) {
      throw new Error("Target host override is not in provider allowed_hosts.");
    }
    if (isDisallowedHost(overrideHostname, options)) {
      throw new Error("Target host override is blocked by SSRF policy.");
    }
    effectiveBase = new URL(`${base.protocol}//${cleanOverride}`);
  } else {
    const originMatches = normalizedAllowedOrigins.has(base.origin);
    const hostMatches = allowedHostSet.has(base.hostname.toLowerCase());
    if (!originMatches && !hostMatches) {
      throw new Error("Provider origin is not in the allowlist.");
    }
    allowedHostSet.add(base.hostname.toLowerCase());
  }

  // Strictly enforce relative path (no protocol, //host, whitespace, or ../)
  if (!capabilityPath.startsWith("/") || capabilityPath.startsWith("//")) {
    throw new Error("Capability path must be a relative path starting with '/'.");
  }
  if (/[\s@\\]/.test(capabilityPath) || capabilityPath.includes("..")) {
    throw new Error("Capability path contains disallowed characters.");
  }
  if (/^https?:/i.test(capabilityPath)) {
    throw new Error("Absolute URLs are not allowed in capability path.");
  }

  const resolved = new URL(capabilityPath, effectiveBase);
  if (
    resolved.origin !== effectiveBase.origin ||
    !allowedHostSet.has(resolved.hostname.toLowerCase())
  ) {
    throw new Error("Resolved URL escaped allowlisted provider host.");
  }

  return resolved;
}

/**
 * Validates a provider-returned media download URL (e.g. generated video URL)
 * against the provider's allowed_hosts list and SSRF protections.
 */
export function validateAllowlistedMediaUrl(
  rawUrl: string,
  allowedHosts: string[],
  options: { allowTestLocalhostHttp?: boolean } = {},
): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error("Invalid media URL.");
  }

  const allowHttpLocal = Boolean(options.allowTestLocalhostHttp);
  if (
    parsed.protocol !== "https:" &&
    !(allowHttpLocal && parsed.protocol === "http:")
  ) {
    throw new Error("Media URL must use HTTPS.");
  }
  if (parsed.username || parsed.password) {
    throw new Error("Media URL must not contain credentials.");
  }
  if (isDisallowedHost(parsed.hostname, options)) {
    throw new Error("Media URL host is blocked by SSRF policy.");
  }
  const normalizedHosts = new Set(
    allowedHosts.map((h) => h.trim().toLowerCase()).filter(Boolean),
  );
  if (!normalizedHosts.has(parsed.hostname.toLowerCase())) {
    throw new Error("Media URL host is not in provider allowed_hosts.");
  }

  return parsed;
}

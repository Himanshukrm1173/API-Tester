import dns from "node:dns/promises";
import net from "node:net";

export interface DnsAddressRecord {
  address: string;
  family: 4 | 6;
}

export type DnsLookupFn = (hostname: string) => Promise<DnsAddressRecord[]>;

export interface CustomSsrfOptions {
  dnsLookup?: DnsLookupFn;
  allowTestLocalhostHttp?: boolean;
}

export interface ValidatedPinnedTarget {
  url: URL;
  originalHostname: string;
  pinnedIp: string;
  pinnedFamily: 4 | 6;
}

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "metadata.google.internal",
  "metadata",
  "169.254.169.254",
  "0.0.0.0",
]);

export const DISALLOWED_CUSTOM_HEADERS = new Set([
  "host",
  "cookie",
  "cookie2",
  "set-cookie",
  "transfer-encoding",
  "content-length",
  "connection",
  "keep-alive",
  "upgrade",
  "te",
  "trailer",
  "proxy-connection",
  "x-forwarded-for",
  "x-real-ip",
  "x-vercel-forwarded-for",
  "cf-connecting-ip",
]);

export function isDisallowedIpv4(ip: string): boolean {
  const parts = ip.split(".").map((n) => Number.parseInt(n, 10));
  if (
    parts.length !== 4 ||
    parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)
  ) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true; // 0.0.0.0/8, 10/8, 127/8
  if (a === 169 && b === 254) return true; // link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16/12
  if (a === 192 && b === 0 && (parts[2] === 0 || parts[2] === 2)) return true; // 192.0.0.0/24, 192.0.2.0/24
  if (a === 192 && b === 168) return true; // 192.168/16
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18/15 benchmarking
  if (a === 198 && b === 51 && parts[2] === 100) return true; // 198.51.100/24 TEST-NET-2
  if (a === 203 && b === 0 && parts[2] === 113) return true; // 203.0.113/24 TEST-NET-3
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64/10
  if (a >= 224) return true; // multicast & broadcast (224.0.0.0 - 255.255.255.255)
  return false;
}

export function expandIpv6Hextets(rawIp: string): number[] | null {
  const lower = rawIp.toLowerCase().replace(/^\[|\]$/g, "").split("%")[0] ?? "";
  if (!lower) return null;

  // Handle embedded IPv4 tail (e.g. ::ffff:127.0.0.1 or ::127.0.0.1)
  let normalized = lower;
  const lastColon = lower.lastIndexOf(":");
  if (lastColon !== -1 && lower.slice(lastColon + 1).includes(".")) {
    const ipv4Part = lower.slice(lastColon + 1);
    if (!net.isIPv4(ipv4Part)) {
      return null;
    }
    const octets = ipv4Part.split(".").map((n) => Number.parseInt(n, 10));
    const hi = ((octets[0]! << 8) | octets[1]!).toString(16);
    const lo = ((octets[2]! << 8) | octets[3]!).toString(16);
    normalized = `${lower.slice(0, lastColon)}:${hi}:${lo}`;
  }

  const dblParts = normalized.split("::");
  if (dblParts.length > 2) return null;

  const left = dblParts[0] ? dblParts[0].split(":").filter(Boolean) : [];
  const right =
    dblParts.length === 2 && dblParts[1]
      ? dblParts[1].split(":").filter(Boolean)
      : [];

  if (dblParts.length === 1 && left.length !== 8) return null;
  const missing = 8 - (left.length + right.length);
  if (missing < 0 || (dblParts.length === 1 && missing !== 0)) return null;

  const full = [...left, ...Array<string>(missing).fill("0"), ...right];
  if (full.length !== 8) return null;

  const hextets: number[] = [];
  for (const h of full) {
    if (!/^[0-9a-f]{1,4}$/.test(h)) return null;
    hextets.push(Number.parseInt(h, 16));
  }
  return hextets;
}

export function isDisallowedIpv6(ip: string): boolean {
  const hextets = expandIpv6Hextets(ip);
  if (!hextets) return true;

  const [h0, h1, h2, h3, h4, h5] = hextets as [
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  const allZeroPrefix =
    h0 === 0 && h1 === 0 && h2 === 0 && h3 === 0 && h4 === 0;

  // ::/96 unspecified, ::1 loopback, and deprecated IPv4-compatible ::/96
  if (allZeroPrefix && h5 === 0) return true;
  // ::ffff:0:0/96 IPv4-mapped IPv6 and ::ffff:0:0:0/96 IPv4-translated (RFC 2765)
  if (allZeroPrefix && h5 === 0xffff) return true;
  if (h0 === 0 && h1 === 0 && h2 === 0 && h3 === 0 && h4 === 0xffff && h5 === 0) {
    return true;
  }
  // 0064:ff9b::/96 and 0064:ff9b:1::/48 NAT64
  if (h0 === 0x0064 && h1 === 0xff9b && (allZeroPrefix || h2 === 1 || (h2 === 0 && h3 === 0))) {
    return true;
  }
  // 0100::/64 Discard-Only
  if (h0 === 0x0100 && h1 === 0 && h2 === 0 && h3 === 0) return true;
  // 2001::/32 Teredo, 2001:2::/48 Benchmarking, 2001:db8::/32 Documentation
  if (h0 === 0x2001 && (h1 === 0 || h1 === 0x0002 || h1 === 0x0db8)) return true;
  // 2002::/16 6to4
  if (h0 === 0x2002) return true;
  // fc00::/7 Unique Local
  if ((h0 & 0xfe00) === 0xfc00) return true;
  // fe80::/10 Link-local & fec0::/10 Site-local
  if ((h0 & 0xffc0) === 0xfe80 || (h0 & 0xffc0) === 0xfec0) return true;
  // ff00::/8 Multicast
  if ((h0 & 0xff00) === 0xff00) return true;

  return false;
}

export function isDisallowedResolvedIp(
  ip: string,
  options: CustomSsrfOptions = {},
): boolean {
  const clean = ip.trim().replace(/^\[|\]$/g, "");
  if (
    options.allowTestLocalhostHttp &&
    (clean === "127.0.0.1" || clean === "::1")
  ) {
    return false;
  }

  const ipType = net.isIP(clean);
  if (ipType === 4) return isDisallowedIpv4(clean);
  if (ipType === 6) return isDisallowedIpv6(clean);
  return true;
}

function isSuspiciousNumericOrLiteralHost(hostname: string): boolean {
  const clean = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!clean) return true;

  // Reject any literal IPv4/IPv6 in URL hostname (DNS hostnames only)
  if (net.isIP(clean) !== 0) return true;

  // Reject single-integer decimal / hex / octal IP tricks (e.g. 2130706433, 0x7f000001, 0177.0.0.1)
  if (/^\d+$/.test(clean) || /^0x[0-9a-f]+$/i.test(clean)) return true;
  const segments = clean.split(".");
  if (
    segments.some(
      (seg) => /^0x[0-9a-f]+$/i.test(seg) || /^0[0-7]+$/.test(seg),
    )
  ) {
    return true;
  }
  if (segments.every((seg) => /^\d+$/.test(seg))) {
    return true;
  }

  return false;
}

export async function defaultDnsLookup(
  hostname: string,
): Promise<DnsAddressRecord[]> {
  const results = await dns.lookup(hostname, { all: true, verbatim: true });
  return results.map((entry) => ({
    address: entry.address,
    family: entry.family === 6 ? 6 : 4,
  }));
}

export function validateCustomHeaderName(name: string): void {
  const clean = name.trim();
  if (!clean || !/^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/.test(clean)) {
    throw new Error(`Invalid header name "${name}".`);
  }
  if (DISALLOWED_CUSTOM_HEADERS.has(clean.toLowerCase())) {
    throw new Error(`Header "${clean}" is blocked by security policy.`);
  }
}

export function validateCustomHeaderValue(value: string): void {
  if (/[\r\n\0]/.test(value)) {
    throw new Error("Header values cannot contain CR, LF, or null bytes.");
  }
}

/**
 * Validates a custom target URL strictly against SSRF policies and resolves
 * DNS once, verifying EVERY returned IP and returning a pinned IP for connection.
 */
export async function validateAndPinCustomUrl(
  rawUrl: string,
  options: CustomSsrfOptions = {},
): Promise<ValidatedPinnedTarget> {
  const trimmed = rawUrl.trim();
  if (!trimmed || /[\s\0]/.test(trimmed)) {
    throw new Error("URL cannot be empty or contain whitespace.");
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("Invalid URL format.");
  }

  const allowLocalHttp = Boolean(options.allowTestLocalhostHttp);
  if (
    parsed.protocol !== "https:" &&
    !(allowLocalHttp && parsed.protocol === "http:")
  ) {
    throw new Error("Custom mode allows HTTPS URLs only.");
  }

  if (parsed.username || parsed.password) {
    throw new Error("URLs with embedded credentials are not allowed.");
  }

  // Standard port 443 only (unless test-only localhost HTTP mode)
  if (!allowLocalHttp && parsed.port !== "" && parsed.port !== "443") {
    throw new Error("Only standard HTTPS port 443 is allowed.");
  }

  const hostname = parsed.hostname
    .toLowerCase()
    .replace(/^\[|\]$/g, "")
    .replace(/\.+$/, "");
  if (!hostname) {
    throw new Error("URL hostname is missing.");
  }

  if (
    !(allowLocalHttp && (hostname === "127.0.0.1" || hostname === "localhost"))
  ) {
    if (
      BLOCKED_HOSTNAMES.has(hostname) ||
      hostname.endsWith(".local") ||
      hostname.endsWith(".internal") ||
      hostname.endsWith(".localhost") ||
      !hostname.includes(".")
    ) {
      throw new Error("Target hostname is blocked by SSRF policy.");
    }

    if (isSuspiciousNumericOrLiteralHost(hostname)) {
      throw new Error("Numeric or IP-literal hostnames are blocked by SSRF policy.");
    }
  }

  if (allowLocalHttp && hostname === "127.0.0.1") {
    return {
      url: parsed,
      originalHostname: parsed.hostname,
      pinnedIp: "127.0.0.1",
      pinnedFamily: 4,
    };
  }

  const lookupFn = options.dnsLookup ?? defaultDnsLookup;
  let records: DnsAddressRecord[];
  try {
    records = await lookupFn(hostname);
  } catch {
    throw new Error("DNS resolution failed for target hostname.");
  }

  if (!records || records.length === 0) {
    throw new Error("Target hostname did not resolve to any IP address.");
  }

  // Validate EVERY resolved IP before selecting the pinned IP
  for (const record of records) {
    if (isDisallowedResolvedIp(record.address, options)) {
      throw new Error("Target hostname resolved to a disallowed private or reserved IP.");
    }
  }

  const pinned = records[0];
  return {
    url: parsed,
    originalHostname: parsed.hostname,
    pinnedIp: pinned.address,
    pinnedFamily: pinned.family,
  };
}

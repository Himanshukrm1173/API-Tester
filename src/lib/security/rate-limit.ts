import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfterSeconds: number;
  backend: "upstash" | "memory" | "unavailable";
  unavailable?: boolean;
  unavailableReason?: string;
}

export const RATE_LIMIT_MAX_REQUESTS = 30;
export const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
export const COSTLY_RATE_LIMIT_MAX_REQUESTS = 5;
export const COSTLY_RATE_LIMIT_WINDOW_MS = 60 * 60 * 1000; // 5 per hour per IP
export const COSTLY_GLOBAL_DAILY_MAX = 200;
export const CUSTOM_RATE_LIMIT_MAX_REQUESTS = 10;
export const CUSTOM_RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000; // 10 per 10 min per IP
export const CUSTOM_GLOBAL_DAILY_MAX = 500;

let warnedUpstashMissing = false;

export function warnIfUpstashMissingInProduction(
  options: {
    nodeEnv?: string;
    upstashUrl?: string;
    upstashToken?: string;
    warnFn?: (message: string) => void;
    forceCheck?: boolean;
  } = {},
): boolean {
  const nodeEnv = options.nodeEnv ?? process.env.NODE_ENV;
  if (nodeEnv !== "production") {
    return false;
  }

  const url = options.upstashUrl ?? process.env.UPSTASH_REDIS_REST_URL;
  const token = options.upstashToken ?? process.env.UPSTASH_REDIS_REST_TOKEN;
  const isConfigured = Boolean(url?.trim() && token?.trim());
  if (isConfigured) {
    return false;
  }

  if (warnedUpstashMissing && !options.forceCheck) {
    return false;
  }

  warnedUpstashMissing = true;
  const warnFn = options.warnFn ?? console.warn;
  warnFn(
    "[security] Upstash Redis env vars (UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN) are not set in production; using per-instance in-memory rate limiting.",
  );
  return true;
}

export class InMemorySlidingWindowLimiter {
  private readonly hits = new Map<string, number[]>();
  private readonly maxRequests: number;
  private readonly windowMs: number;

  constructor(
    maxRequests = RATE_LIMIT_MAX_REQUESTS,
    windowMs = RATE_LIMIT_WINDOW_MS,
  ) {
    this.maxRequests = maxRequests;
    this.windowMs = windowMs;
  }

  check(key: string, nowMs = Date.now()): RateLimitResult {
    const cutoff = nowMs - this.windowMs;
    const prev = this.hits.get(key) ?? [];
    const active = prev.filter((ts) => ts > cutoff);

    if (active.length >= this.maxRequests) {
      this.hits.set(key, active);
      const oldest = active[0] ?? nowMs;
      const retryAfterMs = Math.max(1000, oldest + this.windowMs - nowMs);
      return {
        allowed: false,
        limit: this.maxRequests,
        remaining: 0,
        retryAfterSeconds: Math.ceil(retryAfterMs / 1000),
        backend: "memory",
      };
    }

    active.push(nowMs);
    this.hits.set(key, active);

    // Prevent unbounded map growth in long-running processes
    if (this.hits.size > 5000) {
      for (const [k, list] of this.hits.entries()) {
        if (list.every((ts) => ts <= cutoff)) {
          this.hits.delete(k);
        }
      }
    }

    return {
      allowed: true,
      limit: this.maxRequests,
      remaining: Math.max(0, this.maxRequests - active.length),
      retryAfterSeconds: 0,
      backend: "memory",
    };
  }
}

let upstashLimiter: Ratelimit | null | undefined;
let upstashCostlyLimiter: Ratelimit | null | undefined;
let upstashCostlyGlobalLimiter: Ratelimit | null | undefined;
let upstashCustomLimiter: Ratelimit | null | undefined;
let upstashCustomGlobalLimiter: Ratelimit | null | undefined;
const memoryLimiter = new InMemorySlidingWindowLimiter();
const costlyMemoryLimiter = new InMemorySlidingWindowLimiter(
  COSTLY_RATE_LIMIT_MAX_REQUESTS,
  COSTLY_RATE_LIMIT_WINDOW_MS,
);
const customMemoryLimiter = new InMemorySlidingWindowLimiter(
  CUSTOM_RATE_LIMIT_MAX_REQUESTS,
  CUSTOM_RATE_LIMIT_WINDOW_MS,
);

function getUpstashLimiter(): Ratelimit | null {
  if (upstashLimiter !== undefined) {
    return upstashLimiter;
  }

  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) {
    warnIfUpstashMissingInProduction();
    upstashLimiter = null;
    return null;
  }

  upstashLimiter = new Ratelimit({
    redis: new Redis({ url, token }),
    limiter: Ratelimit.slidingWindow(RATE_LIMIT_MAX_REQUESTS, "10 m"),
    analytics: false,
    prefix: "api-key-tester:ratelimit",
  });
  return upstashLimiter;
}

function getUpstashCostlyLimiter(): Ratelimit | null {
  if (upstashCostlyLimiter !== undefined) {
    return upstashCostlyLimiter;
  }

  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) {
    warnIfUpstashMissingInProduction();
    upstashCostlyLimiter = null;
    return null;
  }

  upstashCostlyLimiter = new Ratelimit({
    redis: new Redis({ url, token }),
    limiter: Ratelimit.slidingWindow(COSTLY_RATE_LIMIT_MAX_REQUESTS, "1 h"),
    analytics: false,
    prefix: "api-key-tester:ratelimit:costly",
  });
  return upstashCostlyLimiter;
}

export async function checkRateLimitByIp(
  ip: string,
): Promise<RateLimitResult> {
  const limiter = getUpstashLimiter();
  if (!limiter) {
    return memoryLimiter.check(ip);
  }

  try {
    const res = await limiter.limit(ip);
    const retryAfterSeconds = res.success
      ? 0
      : Math.max(1, Math.ceil((res.reset - Date.now()) / 1000));
    return {
      allowed: res.success,
      limit: res.limit,
      remaining: res.remaining,
      retryAfterSeconds,
      backend: "upstash",
    };
  } catch {
    return memoryLimiter.check(ip);
  }
}

function getUpstashCostlyGlobalLimiter(): Ratelimit | null {
  if (upstashCostlyGlobalLimiter !== undefined) {
    return upstashCostlyGlobalLimiter;
  }

  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) {
    upstashCostlyGlobalLimiter = null;
    return null;
  }

  upstashCostlyGlobalLimiter = new Ratelimit({
    redis: new Redis({ url, token }),
    limiter: Ratelimit.fixedWindow(COSTLY_GLOBAL_DAILY_MAX, "24 h"),
    analytics: false,
    prefix: "api-key-tester:ratelimit:costly:global",
  });
  return upstashCostlyGlobalLimiter;
}

export async function checkCostlyRateLimitByIp(
  ip: string,
  options: {
    nodeEnv?: string;
    upstashUrl?: string;
    upstashToken?: string;
  } = {},
): Promise<RateLimitResult> {
  const nodeEnv = options.nodeEnv ?? process.env.NODE_ENV;
  const hasExplicitEnvOverride =
    options.upstashUrl !== undefined || options.upstashToken !== undefined;
  const url = hasExplicitEnvOverride
    ? options.upstashUrl
    : process.env.UPSTASH_REDIS_REST_URL;
  const token = hasExplicitEnvOverride
    ? options.upstashToken
    : process.env.UPSTASH_REDIS_REST_TOKEN;

  const limiter =
    hasExplicitEnvOverride && (!url?.trim() || !token?.trim())
      ? null
      : getUpstashCostlyLimiter();

  if (!limiter || !url?.trim() || !token?.trim()) {
    if (nodeEnv === "production") {
      return {
        allowed: false,
        limit: COSTLY_RATE_LIMIT_MAX_REQUESTS,
        remaining: 0,
        retryAfterSeconds: 60,
        backend: "unavailable",
        unavailable: true,
        unavailableReason:
          "Costly tests require Upstash Redis rate limiting in production.",
      };
    }
    return costlyMemoryLimiter.check(ip);
  }

  try {
    const res = await limiter.limit(ip);
    const globalLimiter = getUpstashCostlyGlobalLimiter();
    if (res.success && globalLimiter) {
      const globalRes = await globalLimiter.limit("global");
      if (!globalRes.success) {
        return {
          allowed: false,
          limit: globalRes.limit,
          remaining: 0,
          retryAfterSeconds: Math.max(
            1,
            Math.ceil((globalRes.reset - Date.now()) / 1000),
          ),
          backend: "upstash",
        };
      }
    }
    const retryAfterSeconds = res.success
      ? 0
      : Math.max(1, Math.ceil((res.reset - Date.now()) / 1000));
    return {
      allowed: res.success,
      limit: res.limit,
      remaining: res.remaining,
      retryAfterSeconds,
      backend: "upstash",
    };
  } catch {
    if (nodeEnv === "production") {
      return {
        allowed: false,
        limit: COSTLY_RATE_LIMIT_MAX_REQUESTS,
        remaining: 0,
        retryAfterSeconds: 60,
        backend: "unavailable",
        unavailable: true,
        unavailableReason:
          "Distributed rate limiting is temporarily unreachable. Costly tests are disabled in fail-closed mode.",
      };
    }
    return costlyMemoryLimiter.check(ip);
  }
}

function getUpstashCustomLimiter(): Ratelimit | null {
  if (upstashCustomLimiter !== undefined) {
    return upstashCustomLimiter;
  }

  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) {
    warnIfUpstashMissingInProduction();
    upstashCustomLimiter = null;
    return null;
  }

  upstashCustomLimiter = new Ratelimit({
    redis: new Redis({ url, token }),
    limiter: Ratelimit.slidingWindow(CUSTOM_RATE_LIMIT_MAX_REQUESTS, "10 m"),
    analytics: false,
    prefix: "api-key-tester:ratelimit:custom",
  });
  return upstashCustomLimiter;
}

function getUpstashCustomGlobalLimiter(): Ratelimit | null {
  if (upstashCustomGlobalLimiter !== undefined) {
    return upstashCustomGlobalLimiter;
  }

  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) {
    upstashCustomGlobalLimiter = null;
    return null;
  }

  upstashCustomGlobalLimiter = new Ratelimit({
    redis: new Redis({ url, token }),
    limiter: Ratelimit.fixedWindow(CUSTOM_GLOBAL_DAILY_MAX, "24 h"),
    analytics: false,
    prefix: "api-key-tester:ratelimit:custom:global",
  });
  return upstashCustomGlobalLimiter;
}

export async function checkCustomRateLimitByIp(
  ip: string,
  options: {
    nodeEnv?: string;
    upstashUrl?: string;
    upstashToken?: string;
  } = {},
): Promise<RateLimitResult> {
  const nodeEnv = options.nodeEnv ?? process.env.NODE_ENV;
  const hasExplicitEnvOverride =
    options.upstashUrl !== undefined || options.upstashToken !== undefined;
  const url = hasExplicitEnvOverride
    ? options.upstashUrl
    : process.env.UPSTASH_REDIS_REST_URL;
  const token = hasExplicitEnvOverride
    ? options.upstashToken
    : process.env.UPSTASH_REDIS_REST_TOKEN;

  const limiter =
    hasExplicitEnvOverride && (!url?.trim() || !token?.trim())
      ? null
      : getUpstashCustomLimiter();

  if (!limiter || !url?.trim() || !token?.trim()) {
    if (nodeEnv === "production") {
      return {
        allowed: false,
        limit: CUSTOM_RATE_LIMIT_MAX_REQUESTS,
        remaining: 0,
        retryAfterSeconds: 60,
        backend: "unavailable",
        unavailable: true,
        unavailableReason:
          "Custom API mode requires Upstash Redis rate limiting in production.",
      };
    }
    return customMemoryLimiter.check(ip);
  }

  try {
    const res = await limiter.limit(ip);
    const globalLimiter = getUpstashCustomGlobalLimiter();
    if (res.success && globalLimiter) {
      const globalRes = await globalLimiter.limit("global");
      if (!globalRes.success) {
        return {
          allowed: false,
          limit: globalRes.limit,
          remaining: 0,
          retryAfterSeconds: Math.max(
            1,
            Math.ceil((globalRes.reset - Date.now()) / 1000),
          ),
          backend: "upstash",
        };
      }
    }
    const retryAfterSeconds = res.success
      ? 0
      : Math.max(1, Math.ceil((res.reset - Date.now()) / 1000));
    return {
      allowed: res.success,
      limit: res.limit,
      remaining: res.remaining,
      retryAfterSeconds,
      backend: "upstash",
    };
  } catch {
    if (nodeEnv === "production") {
      return {
        allowed: false,
        limit: CUSTOM_RATE_LIMIT_MAX_REQUESTS,
        remaining: 0,
        retryAfterSeconds: 60,
        backend: "unavailable",
        unavailable: true,
        unavailableReason:
          "Distributed rate limiting is temporarily unreachable. Custom API mode is disabled in fail-closed mode.",
      };
    }
    return customMemoryLimiter.check(ip);
  }
}

function sanitizeIpCandidate(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim().replace(/^\[|\]$/g, "");
  if (!trimmed || trimmed.length > 64) return null;
  // Accept IPv4 or IPv6 literals only (reject spoofed commas, spaces, or text)
  if (!/^[0-9a-fA-F:.]+$/.test(trimmed)) {
    return null;
  }
  return trimmed;
}

/**
 * Extracts a trustworthy client IP for Vercel / reverse proxies.
 * Intentionally ignores client-controllable `x-forwarded-for`: on Vercel,
 * the Edge Network overwrites `x-real-ip` and sets `x-vercel-forwarded-for`.
 */
export function extractClientIp(
  headers: Headers,
  directIp?: string | null,
): string {
  const runtimeIp = sanitizeIpCandidate(directIp);
  if (runtimeIp) return runtimeIp;

  const realIp = sanitizeIpCandidate(headers.get("x-real-ip"));
  if (realIp) return realIp;

  const vercelForwarded = headers.get("x-vercel-forwarded-for");
  if (vercelForwarded) {
    // Vercel appends its verified client IP; take single entry or right-most hop
    const hops = vercelForwarded.split(",").map((part) => part.trim());
    for (let i = hops.length - 1; i >= 0; i--) {
      const candidate = sanitizeIpCandidate(hops[i]);
      if (candidate) return candidate;
    }
  }

  return "127.0.0.1";
}

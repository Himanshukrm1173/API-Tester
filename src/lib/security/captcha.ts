const TURNSTILE_VERIFY_URL =
  "https://challenges.cloudflare.com/turnstile/v0/siteverify";

export interface CaptchaVerificationResult {
  ok: boolean;
  mode: "enforced" | "dev-bypass";
  unavailable?: boolean;
  reason?: string;
}

export function isTurnstileConfigured(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return Boolean(
    env.TURNSTILE_SECRET_KEY?.trim() &&
      env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim(),
  );
}

/**
 * Verifies a Cloudflare Turnstile token before running costly tests.
 * In local dev when Turnstile env vars are unset, skips verification and flags
 * `mode: "dev-bypass"` so the UI can show a dev-mode notice.
 */
export async function verifyTurnstileToken(options: {
  token?: string | null;
  ip: string;
  fetchFn?: typeof fetch;
  secretKey?: string;
  siteKey?: string;
  nodeEnv?: string;
}): Promise<CaptchaVerificationResult> {
  const secretKey = options.secretKey ?? process.env.TURNSTILE_SECRET_KEY;
  const siteKey =
    options.siteKey ?? process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  const nodeEnv = options.nodeEnv ?? process.env.NODE_ENV;

  if (!secretKey?.trim() || !siteKey?.trim()) {
    if (nodeEnv === "production") {
      return {
        ok: false,
        mode: "enforced",
        unavailable: true,
        reason:
          "CAPTCHA verification is required in production but Turnstile environment variables are not configured.",
      };
    }
    return { ok: true, mode: "dev-bypass" };
  }

  const trimmedToken = options.token?.trim();
  if (!trimmedToken) {
    return {
      ok: false,
      mode: "enforced",
      reason: "CAPTCHA verification is required before running costly tests.",
    };
  }

  try {
    const fetchImpl = options.fetchFn ?? fetch;
    const body = new URLSearchParams({
      secret: secretKey.trim(),
      response: trimmedToken,
      remoteip: options.ip,
    });

    const response = await fetchImpl(TURNSTILE_VERIFY_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
      redirect: "manual",
      signal: AbortSignal.timeout(5000),
    });

    if (!response.ok) {
      return {
        ok: false,
        mode: "enforced",
        unavailable: true,
        reason: "CAPTCHA verification service returned an error.",
      };
    }

    const payload = (await response.json()) as {
      success?: unknown;
      "error-codes"?: unknown;
    };
    if (payload.success === true) {
      return { ok: true, mode: "enforced" };
    }

    const errorCodes = Array.isArray(payload["error-codes"])
      ? payload["error-codes"].filter(
          (code): code is string => typeof code === "string",
        )
      : [];

    if (payload.success !== false || errorCodes.some((code) =>
      ["internal-error", "invalid-input-secret", "missing-input-secret"].includes(code))) {
      return { ok: false, mode: "enforced", unavailable: true,
        reason: "Verification service unavailable. Try again later." };
    }

    let reason = "CAPTCHA verification failed. Please complete the challenge again.";
    if (errorCodes.includes("timeout-or-duplicate")) {
      reason =
        "CAPTCHA token expired or was already used. Please complete the challenge again.";
    } else if (errorCodes.includes("invalid-input-response")) {
      reason =
        "Invalid CAPTCHA verification response. Please complete the challenge again.";
    }

    return {
      ok: false,
      mode: "enforced",
      reason,
    };
  } catch {
    return {
      ok: false,
      mode: "enforced",
      unavailable: true,
      reason: "Unable to verify CAPTCHA challenge.",
    };
  }
}

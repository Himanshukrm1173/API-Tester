import { z } from "zod";

const baseEnvSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.string().url(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(10),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(10),
});

const productionOnlyEnvSchema = z.object({
  UPSTASH_REDIS_REST_URL: z.string().url(),
  UPSTASH_REDIS_REST_TOKEN: z.string().min(10),
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: z.string().min(5),
  TURNSTILE_SECRET_KEY: z.string().min(5),
});

export interface EnvValidationReport {
  ok: boolean;
  missingNames: string[];
  productionMissingNames: string[];
}

/**
 * Validates environment variable presence/shape without ever exposing or logging values.
 */
export function validateStartupEnv(
  env: Record<string, string | undefined> = process.env,
): EnvValidationReport {
  const missingNames: string[] = [];
  const productionMissingNames: string[] = [];

  const baseParsed = baseEnvSchema.safeParse(env);
  if (!baseParsed.success) {
    for (const issue of baseParsed.error.issues) {
      const name = String(issue.path[0] ?? "UNKNOWN");
      if (!missingNames.includes(name)) missingNames.push(name);
    }
  }

  if (env.NODE_ENV === "production") {
    const prodParsed = productionOnlyEnvSchema.safeParse(env);
    if (!prodParsed.success) {
      for (const issue of prodParsed.error.issues) {
        const name = String(issue.path[0] ?? "UNKNOWN");
        if (!productionMissingNames.includes(name)) {
          productionMissingNames.push(name);
        }
      }
    }
  }

  return {
    ok: missingNames.length === 0 && productionMissingNames.length === 0,
    missingNames,
    productionMissingNames,
  };
}

let loggedStartupEnv = false;

export function warnMissingStartupEnv(
  env: Record<string, string | undefined> = process.env,
  warnFn: (message: string) => void = console.warn,
): EnvValidationReport {
  const report = validateStartupEnv(env);
  if (!loggedStartupEnv) {
    loggedStartupEnv = true;
    if (report.missingNames.length > 0) {
      warnFn(
        `[security] Missing required env vars: ${report.missingNames.join(", ")}`,
      );
    }
    if (report.productionMissingNames.length > 0) {
      warnFn(
        `[security] Missing production fail-closed env vars (costly & /api/custom will return 503): ${report.productionMissingNames.join(", ")}`,
      );
    }
  }
  return report;
}

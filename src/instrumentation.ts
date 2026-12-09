import { warnMissingStartupEnv } from "@/lib/security/env";
import { warnIfUpstashMissingInProduction } from "@/lib/security/rate-limit";

export function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    warnMissingStartupEnv();
    warnIfUpstashMissingInProduction();
  }
}

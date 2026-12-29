import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import nextConfig from "../next.config";
import { GET as getHealth } from "../src/app/api/health/route";
import {
  isTurnstileSubmitBlocked,
  TURNSTILE_VERIFY_PROMPT,
} from "../src/components/turnstile-widget";
import { handleCustomPost } from "../src/lib/custom/route-handler";
import { verifyTurnstileToken } from "../src/lib/security/captcha";
import { validateStartupEnv } from "../src/lib/security/env";
import { checkSameOriginRequest } from "../src/lib/security/origin-guard";
import {
  checkCostlyRateLimitByIp,
  checkCustomRateLimitByIp,
} from "../src/lib/security/rate-limit";
import { handleTestPost } from "../src/lib/test-engine/route-handler";
import { handlePollStatusPost } from "../src/lib/test-engine/status-route-handler";
import type { Capability, Provider } from "../src/lib/supabase/types";

const NOW = "2026-12-10T00:00:00Z";

function makeProvider(): Provider {
  return {
    id: "77777777-7777-7777-7777-777777777777",
    slug: "mock-phase7",
    name: "Mock Phase 7",
    aliases: [],
    category: ["llm"],
    base_url: "http://127.0.0.1:9999",
    allowed_hosts: ["127.0.0.1"],
    auth_type: "bearer",
    auth_header_name: "Authorization",
    docs_url: "https://example.com/docs",
    free_offer_type: "api_access",
    free_offer_note: "Mock",
    offer_status: "active",
    source_url: "https://example.com/source",
    last_verified: "2026-12-10",
    created_at: NOW,
  };
}

function makeCapability(costWarning: boolean): Capability {
  return {
    id: costWarning
      ? "77777777-7777-7777-7777-777777777702"
      : "77777777-7777-7777-7777-777777777701",
    provider_id: "77777777-7777-7777-7777-777777777777",
    key: costWarning ? "image_generation" : "text",
    label: costWarning ? "Image Generation" : "Text",
    method: "POST",
    path: costWarning ? "/v1/images/generations" : "/v1/chat/completions",
    request_template: { model: "mock", prompt: "{{prompt}}" },
    success_rule: { status: [200] },
    cost_warning: costWarning,
    asset_type: null,
    async_job: false,
    poll_path: null,
    host: null,
    max_response_bytes: 1024 * 1024,
    max_wait_ms: null,
    job_id_pattern: null,
    fallback_endpoints: null,
    model_selection: null,
    source_url: "https://example.com/docs",
    confirmation_note: null,
    created_at: NOW,
  };
}

test("Phase 7: production fail-closed refuses missing Turnstile and Upstash with unavailable=true", async () => {
  const captchaRes = await verifyTurnstileToken({
    token: "",
    ip: "198.51.100.1",
    secretKey: "",
    siteKey: "",
    nodeEnv: "production",
  });
  assert.equal(captchaRes.ok, false);
  assert.equal(captchaRes.unavailable, true);

  const costlyLimit = await checkCostlyRateLimitByIp("198.51.100.1", {
    nodeEnv: "production",
    upstashUrl: "",
    upstashToken: "",
  });
  assert.equal(costlyLimit.allowed, false);
  assert.equal(costlyLimit.backend, "unavailable");
  assert.equal(costlyLimit.unavailable, true);

  const customLimit = await checkCustomRateLimitByIp("198.51.100.1", {
    nodeEnv: "production",
    upstashUrl: "",
    upstashToken: "",
  });
  assert.equal(customLimit.allowed, false);
  assert.equal(customLimit.backend, "unavailable");
  assert.equal(customLimit.unavailable, true);
});

test("Phase 7: /api/test returns 503 for costly tests when fail-closed, while normal text still works", async () => {
  const provider = makeProvider();
  const textCap = makeCapability(false);
  const costlyCap = makeCapability(true);

  const costlyReq = new Request("http://localhost:3000/api/test", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      costConfirmed: true,
      providerSlug: provider.slug,
      capabilityKey: costlyCap.key,
      apiKey: "dummy-phase7-key-123456",
    }),
  });

  const costlyRes = await handleTestPost(costlyReq, {
    loadCatalogBySlug: async () => ({
      provider,
      capabilities: [textCap, costlyCap],
    }),
    checkRateLimit: async () => ({
      allowed: true,
      limit: 30,
      remaining: 29,
      retryAfterSeconds: 0,
      backend: "memory",
    }),
    checkCostlyRateLimit: async () => ({
      allowed: false,
      limit: 5,
      remaining: 0,
      retryAfterSeconds: 60,
      backend: "unavailable",
      unavailable: true,
      unavailableReason: "Upstash Redis unavailable in production.",
    }),
  });

  assert.equal(costlyRes.status, 503);
  assert.match(costlyRes.headers.get("cache-control") ?? "", /no-store/);

  // Normal text test uses fallback rate limiter and succeeds via mocked fetch
  const textReq = new Request("http://localhost:3000/api/test", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      costConfirmed: true,
      providerSlug: provider.slug,
      capabilityKey: textCap.key,
      apiKey: "dummy-phase7-key-123456",
    }),
  });

  const textRes = await handleTestPost(textReq, {
    allowTestLocalhostHttp: true,
    loadCatalogBySlug: async () => ({
      provider,
      capabilities: [textCap, costlyCap],
    }),
    checkRateLimit: async () => ({
      allowed: true,
      limit: 30,
      remaining: 29,
      retryAfterSeconds: 0,
      backend: "memory",
    }),
    fetchFn: async () =>
      new Response(JSON.stringify({ ok: true, choices: [{ message: { content: "hi" } }] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
  });

  assert.equal(textRes.status, 200);
});

test("Phase 7: /api/custom returns 503 when Upstash or Turnstile is unavailable in production", async () => {
  const req = new Request("http://localhost:3000/api/custom", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: "Test",
      method: "GET",
      url: "https://example.com",
      costConfirmed: true,
      authType: "none",
    }),
  });

  const res = await handleCustomPost(req, {
    checkRateLimit: async () => ({
      allowed: false,
      limit: 10,
      remaining: 0,
      retryAfterSeconds: 60,
      backend: "unavailable",
      unavailable: true,
      unavailableReason: "Upstash Redis is required in production.",
    }),
  });

  assert.equal(res.status, 503);
  assert.match(res.headers.get("cache-control") ?? "", /no-store/);
});

test("Phase 7: validateStartupEnv reports missing variable names only and never values", () => {
  const secretValue = "SUPER_SECRET_SHOULD_NEVER_APPEAR_IN_REPORT";
  const report = validateStartupEnv({
    NODE_ENV: "production",
    NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
    NEXT_PUBLIC_SUPABASE_ANON_KEY: secretValue,
  });
  assert.equal(report.ok, false);
  assert.ok(report.missingNames.includes("SUPABASE_SERVICE_ROLE_KEY"));
  assert.ok(report.productionMissingNames.includes("UPSTASH_REDIS_REST_URL"));
  assert.ok(report.productionMissingNames.includes("TURNSTILE_SECRET_KEY"));
  assert.equal(JSON.stringify(report).includes(secretValue), false);
});

test("Phase 7: next.config headers enforce CSP, HSTS, X-Frame-Options, and Cache-Control: no-store on /api/*", async () => {
  assert.ok(typeof nextConfig.headers === "function");
  const rules = await nextConfig.headers!();

  const apiRule = rules.find((r) => r.source === "/api/(.*)");
  assert.ok(apiRule, "Missing /api/(.*) header rule");
  const apiCache = apiRule.headers.find((h) => h.key === "Cache-Control");
  assert.ok(apiCache?.value.includes("no-store"));

  const globalRule = rules.find((r) => r.source === "/(.*)");
  assert.ok(globalRule, "Missing global /(.*) header rule");
  const byKey = new Map(globalRule.headers.map((h) => [h.key, h.value]));

  const csp = byKey.get("Content-Security-Policy") ?? "";
  assert.ok(csp.includes("https://challenges.cloudflare.com"));
  assert.ok(csp.includes("frame-ancestors 'none'"));
  assert.ok(csp.includes("object-src 'none'"));
  assert.ok(!csp.includes("unsafe-eval"));
  assert.ok(byKey.get("Strict-Transport-Security")?.includes("max-age=31536000"));
  assert.equal(byKey.get("X-Content-Type-Options"), "nosniff");
  assert.equal(byKey.get("X-Frame-Options"), "DENY");
  assert.ok(byKey.has("Referrer-Policy"));
  assert.ok(byKey.has("Permissions-Policy"));
});

test("Phase 7: /api/health returns 200 healthy with no-store and no secrets", async () => {
  const res = await getHealth();
  assert.equal(res.status, 200);
  assert.match(res.headers.get("cache-control") ?? "", /no-store/);
  const json = (await res.json()) as { ok: boolean; status: string };
  assert.equal(json.ok, true);
  assert.equal(json.status, "healthy");
});

test("Phase 7: browser requests missing Origin/Referer or valid Sec-Fetch-Site are rejected", () => {
  const missingOriginBrowserReq = new Request("http://localhost:3000/api/test", {
    method: "POST",
    headers: {
      "sec-fetch-site": "same-origin",
      "sec-fetch-mode": "cors",
    },
  });
  assert.equal(checkSameOriginRequest(missingOriginBrowserReq).allowed, false);

  const mismatchedFetchModeReq = new Request("http://localhost:3000/api/test", {
    method: "POST",
    headers: {
      "sec-fetch-mode": "cors",
    },
  });
  assert.equal(checkSameOriginRequest(mismatchedFetchModeReq).allowed, false);
});

test("Phase 7: Turnstile unavailable returns 503 on costly /api/test and /api/custom, and invalid token returns 400", async () => {
  const provider = makeProvider();
  const costlyCap = makeCapability(true);

  const costlyCaptcha503 = await handleTestPost(
    new Request("http://localhost:3000/api/test", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        costConfirmed: true,
        providerSlug: provider.slug,
        capabilityKey: costlyCap.key,
        apiKey: "dummy-phase7-key-123456",
      }),
    }),
    {
      loadCatalogBySlug: async () => ({
        provider,
        capabilities: [costlyCap],
      }),
      checkRateLimit: async () => ({
        allowed: true,
        limit: 30,
        remaining: 29,
        retryAfterSeconds: 0,
        backend: "memory",
      }),
      checkCostlyRateLimit: async () => ({
        allowed: true,
        limit: 5,
        remaining: 4,
        retryAfterSeconds: 0,
        backend: "upstash",
      }),
      verifyCaptcha: async () => ({
        ok: false,
        mode: "enforced",
        unavailable: true,
        reason: "Turnstile not configured in production.",
      }),
    },
  );
  assert.equal(costlyCaptcha503.status, 503);

  const customCaptcha503 = await handleCustomPost(
    new Request("http://localhost:3000/api/custom", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Test",
        method: "GET",
        url: "https://example.com",
        costConfirmed: true,
        authType: "none",
      }),
    }),
    {
      checkRateLimit: async () => ({
        allowed: true,
        limit: 10,
        remaining: 9,
        retryAfterSeconds: 0,
        backend: "upstash",
      }),
      verifyCaptcha: async () => ({
        ok: false,
        mode: "enforced",
        unavailable: true,
        reason: "Turnstile not configured in production.",
      }),
    },
  );
  assert.equal(customCaptcha503.status, 503);

  const customCaptcha400 = await handleCustomPost(
    new Request("http://localhost:3000/api/custom", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Test",
        method: "GET",
        url: "https://example.com",
        costConfirmed: true,
        authType: "none",
      }),
    }),
    {
      checkRateLimit: async () => ({
        allowed: true,
        limit: 10,
        remaining: 9,
        retryAfterSeconds: 0,
        backend: "upstash",
      }),
      verifyCaptcha: async () => ({
        ok: false,
        mode: "enforced",
        reason: "Invalid CAPTCHA token.",
      }),
    },
  );
  assert.equal(customCaptcha400.status, 400);
});

test("Phase 7: /api/test/status enforces cross-origin 403, rate-limit 429, malformed JSON 400, and 404", async () => {
  const crossSite = await handlePollStatusPost(
    new Request("http://localhost:3000/api/test/status", {
      method: "POST",
      headers: { "sec-fetch-site": "cross-site" },
      body: "{}",
    }),
  );
  assert.equal(crossSite.status, 403);

  const rateLimited = await handlePollStatusPost(
    new Request("http://localhost:3000/api/test/status", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    }),
    {
      checkRateLimit: async () => ({
        allowed: false,
        limit: 30,
        remaining: 0,
        retryAfterSeconds: 42,
        backend: "memory",
      }),
    },
  );
  assert.equal(rateLimited.status, 429);
  assert.equal(rateLimited.headers.get("retry-after"), "42");

  const badJson = await handlePollStatusPost(
    new Request("http://localhost:3000/api/test/status", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{bad",
    }),
    {
      checkRateLimit: async () => ({
        allowed: true,
        limit: 30,
        remaining: 29,
        retryAfterSeconds: 0,
        backend: "memory",
      }),
    },
  );
  assert.equal(badJson.status, 400);

  const notFound = await handlePollStatusPost(
    new Request("http://localhost:3000/api/test/status", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        providerSlug: "missing-provider",
        capabilityKey: "video_generation",
        apiKey: "dummy-phase7-key-123456",
        jobId: "job_12345",
      }),
    }),
    {
      checkRateLimit: async () => ({
        allowed: true,
        limit: 30,
        remaining: 29,
        retryAfterSeconds: 0,
        backend: "memory",
      }),
      loadCatalogBySlug: async () => null,
    },
  );
  assert.equal(notFound.status, 404);
});

test("Phase 7 Turnstile: UI submit guard, prompt, token reset wiring, and server 400 error-code handling", async () => {
  // 1. UI button disabled / missing token blocked state
  assert.equal(isTurnstileSubmitBlocked("1x00000000000000000000AA", ""), true);
  assert.equal(
    isTurnstileSubmitBlocked("1x00000000000000000000AA", "   "),
    true,
  );
  assert.equal(
    isTurnstileSubmitBlocked("1x00000000000000000000AA", "valid-tok"),
    false,
  );
  assert.equal(isTurnstileSubmitBlocked(null, ""), false);
  assert.equal(
    TURNSTILE_VERIFY_PROMPT,
    "Complete the Cloudflare verification above to continue.",
  );

  // 2. Verify client components use TurnstileWidget, reset token after submit, and never reference TURNSTILE_SECRET_KEY
  for (const rel of [
    "src/components/turnstile-widget.tsx",
    "src/components/provider-tester.tsx",
    "src/components/custom-api-tester.tsx",
  ]) {
    const src = fs.readFileSync(path.resolve(process.cwd(), rel), "utf8");
    assert.equal(
      src.includes("TURNSTILE_SECRET_KEY"),
      false,
      `${rel} must never reference TURNSTILE_SECRET_KEY`,
    );
    if (rel !== "src/components/turnstile-widget.tsx") {
      assert.ok(src.includes("TurnstileWidget"), `${rel} must render TurnstileWidget`);
      assert.ok(
        src.includes("isTurnstileSubmitBlocked"),
        `${rel} must disable submit when token missing`,
      );
      assert.ok(
        src.includes("setTurnstileResetKey"),
        `${rel} must reset Turnstile widget after submit`,
      );
    }
  }

  // 3. CSP connect-src allows https://challenges.cloudflare.com
  const rules = await nextConfig.headers!();
  const globalRule = rules.find((r) => r.source === "/(.*)")!;
  const csp =
    globalRule.headers.find((h) => h.key === "Content-Security-Policy")
      ?.value ?? "";
  assert.ok(
    /connect-src[^;]*https:\/\/challenges\.cloudflare\.com/.test(csp),
    "CSP connect-src must include https://challenges.cloudflare.com",
  );

  // 4. Server returns 400 with clear messages for missing/invalid Turnstile tokens (never exposing secret/token)
  const secretDummy = "DUMMY_TURNSTILE_SECRET_999";
  const tokenDummy = "DUMMY_TURNSTILE_TOKEN_888";

  const missingRes = await verifyTurnstileToken({
    token: "",
    ip: "198.51.100.10",
    secretKey: secretDummy,
    siteKey: "1x00000000000000000000AA",
    nodeEnv: "production",
  });
  assert.equal(missingRes.ok, false);
  assert.equal(missingRes.unavailable, undefined);

  const dupRes = await verifyTurnstileToken({
    token: tokenDummy,
    ip: "198.51.100.10",
    secretKey: secretDummy,
    siteKey: "1x00000000000000000000AA",
    nodeEnv: "production",
    fetchFn: async () =>
      new Response(
        JSON.stringify({
          success: false,
          "error-codes": ["timeout-or-duplicate"],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
  });
  assert.equal(dupRes.ok, false);
  assert.match(dupRes.reason ?? "", /expired or was already used/i);
  assert.equal((dupRes.reason ?? "").includes(secretDummy), false);
  assert.equal((dupRes.reason ?? "").includes(tokenDummy), false);

  const provider = makeProvider();
  const costlyCap = makeCapability(true);
  const routeMissingRes = await handleTestPost(
    new Request("http://localhost:3000/api/test", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        costConfirmed: true,
        providerSlug: provider.slug,
        capabilityKey: costlyCap.key,
        apiKey: "dummy-phase7-key-123456",
      }),
    }),
    {
      loadCatalogBySlug: async () => ({
        provider,
        capabilities: [costlyCap],
      }),
      checkRateLimit: async () => ({
        allowed: true,
        limit: 30,
        remaining: 29,
        retryAfterSeconds: 0,
        backend: "memory",
      }),
      checkCostlyRateLimit: async () => ({
        allowed: true,
        limit: 5,
        remaining: 4,
        retryAfterSeconds: 0,
        backend: "upstash",
      }),
      verifyCaptcha: (opts) =>
        verifyTurnstileToken({
          ...opts,
          secretKey: secretDummy,
          siteKey: "1x00000000000000000000AA",
          nodeEnv: "production",
        }),
    },
  );
  assert.equal(routeMissingRes.status, 400);
});

test("Consent is enforced server-side even on unflagged text and embeddings", async () => {
  const provider = makeProvider();
  for (const key of ["text", "embeddings", "tts"]) {
    const capability = { ...makeCapability(false), key };
    const response = await handleTestPost(new Request("http://localhost/api/test", {
      method: "POST",
      headers: { host: "localhost", origin: "http://localhost", "sec-fetch-site": "same-origin" },
      body: JSON.stringify({ providerSlug: provider.slug, capabilityKey: key, apiKey: "dummy" }),
    }), {
      loadCatalogBySlug: async () => ({ provider, capabilities: [capability] }),
      fetchFn: async () => assert.fail("Unexpected provider request"),
    });
    assert.equal(response.status, 400);
    assert.match(await response.text(), /Confirm possible charges/);
  }
});

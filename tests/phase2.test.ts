import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";
import test from "node:test";
import { InMemorySlidingWindowLimiter } from "../src/lib/security/rate-limit";
import { redactSecret, redactUnknown } from "../src/lib/security/redaction";
import { buildSafeProviderUrl } from "../src/lib/security/url-guard";
import type { Capability, Provider } from "../src/lib/supabase/types";
import { executeCapabilityTest } from "../src/lib/test-engine/engine";
import { handleTestPost } from "../src/lib/test-engine/route-handler";
import { mapHttpStatusToResult } from "../src/lib/test-engine/status";

const DUMMY_KEY = ["sk", "dummy", "leak", "check", "99887766"].join("-");
const NOW = "2026-12-09T00:00:00.000Z";

function makeProvider(baseUrl: string): Provider {
  return {
    id: "11111111-1111-1111-1111-111111111111",
    slug: "mock-provider",
    name: "Mock Provider",
    base_url: baseUrl,
    allowed_hosts: [],
    aliases: [],
    category: [],
    auth_type: "bearer",
    auth_header_name: "Authorization",
    docs_url: "https://example.com/docs",
    free_offer_type: "api_access",
    free_offer_note: "Mock test provider",
    offer_status: "active",
    source_url: "https://example.com/source",
    last_verified: "2026-12-09",
    created_at: NOW,
  };
}

function makeListModelsCap(providerId: string): Capability {
  return {
    id: "22222222-2222-2222-2222-222222222221",
    provider_id: providerId,
    key: "list_models",
    label: "List Models",
    method: "GET",
    path: "/v1beta/models",
    request_template: null,
    success_rule: { status: [200], jsonHasNonEmptyArray: "models" },
    cost_warning: false,
    asset_type: null,
    async_job: false,
    poll_path: null,
    source_url: "https://example.com/models",
    confirmation_note: null,
    fallback_endpoints: null,
    model_selection: {
      items_path: "models",
      id_field: "name",
      strip_prefix: "models/",
    },
    created_at: NOW,
  };
}

function makeTextCap(providerId: string): Capability {
  return {
    id: "22222222-2222-2222-2222-222222222222",
    provider_id: providerId,
    key: "text",
    label: "Text Generation",
    method: "POST",
    path: "/v1beta/interactions",
    request_template: { model: "{{model}}", input: "{{prompt}}" },
    success_rule: {
      status: [200],
      jsonPathEquals: { path: "status", value: "completed" },
    },
    cost_warning: false,
    asset_type: null,
    async_job: false,
    poll_path: null,
    source_url: "https://example.com/interactions",
    confirmation_note: null,
    fallback_endpoints: [
      {
        method: "POST",
        path: "/v1beta/models/{{model}}:generateContent",
        request_template: {
          contents: [{ parts: [{ text: "{{prompt}}" }] }],
        },
        success_rule: {
          status: [200],
          jsonPathExists: "candidates[0].content.parts[0].text",
        },
        source_url: "https://example.com/generate",
      },
    ],
    model_selection: {
      default_model: "gemini-3.5-flash-lite",
      preferred_models: ["gemini-3.5-flash-lite", "gemini-2.0-flash"],
      require_method: "generateContent",
      exclude_substrings: ["tts", "embed"],
    },
    created_at: NOW,
  };
}

test("redaction removes full key, substrings, headers, body text, and nested JSON values", () => {
  const halfSubstring = "leak-check-9988";
  const urlEncoded = encodeURIComponent(DUMMY_KEY);
  const b64 = Buffer.from(DUMMY_KEY, "utf8").toString("base64");

  const payload = {
    headers: {
      Authorization: `Bearer ${DUMMY_KEY}`,
      "x-goog-api-key": DUMMY_KEY,
      "api-subscription-key": "custom-secret-value",
      "content-type": "application/json",
    },
    body: `Upstream rejected key ${DUMMY_KEY}, fragment=${halfSubstring}, encoded=${urlEncoded}, b64=${b64}`,
    nested: [
      {
        error: new Error(`Failed auth for ${halfSubstring}`),
        deep: { echoedKey: DUMMY_KEY },
      },
    ],
  };

  const redacted = redactUnknown(payload, DUMMY_KEY);
  const serialized = JSON.stringify(redacted);

  assert.equal(serialized.includes(DUMMY_KEY), false);
  assert.equal(serialized.includes(halfSubstring), false);
  assert.equal(serialized.includes("99887766"), false);
  assert.equal(serialized.includes(urlEncoded), false);
  assert.equal(serialized.includes(b64), false);
  assert.equal(serialized.includes("custom-secret-value"), false);
  assert.equal(serialized.includes("[REDACTED]"), true);

  const secretString = redactSecret(
    `Bearer ${DUMMY_KEY} failed on ${halfSubstring}`,
    DUMMY_KEY,
  );
  assert.equal(secretString.includes(DUMMY_KEY), false);
  assert.equal(secretString.includes(halfSubstring), false);
});

test("status mapping translates HTTP statuses and timeouts accurately", () => {
  assert.equal(
    mapHttpStatusToResult({ httpStatus: 401 }).status,
    "NO_ACCESS",
  );
  assert.equal(
    mapHttpStatusToResult({ httpStatus: 403 }).status,
    "NO_ACCESS",
  );
  assert.equal(
    mapHttpStatusToResult({ httpStatus: 404 }).status,
    "NOT_SUPPORTED",
  );
  assert.equal(
    mapHttpStatusToResult({ httpStatus: 429 }).status,
    "RATE_LIMITED",
  );
  assert.equal(mapHttpStatusToResult({ httpStatus: 500 }).status, "FAIL");
  assert.equal(mapHttpStatusToResult({ httpStatus: 503 }).status, "FAIL");
  assert.equal(
    mapHttpStatusToResult({ httpStatus: null, timedOut: true }).status,
    "TIMEOUT",
  );
  assert.equal(
    mapHttpStatusToResult({ httpStatus: 200, rulePassed: true }).status,
    "PASS",
  );
  assert.equal(
    mapHttpStatusToResult({ httpStatus: 200, rulePassed: false }).status,
    "FAIL",
  );
});

test("SSRF guard and route validation reject non-allowlisted hosts, private IPs, and client URLs", async () => {
  assert.throws(
    () =>
      buildSafeProviderUrl(
        "https://evil.example.com",
        "/v1/models",
        ["https://api.openai.com"],
      ),
    /allowlist/i,
  );

  assert.throws(
    () =>
      buildSafeProviderUrl(
        "http://169.254.169.254",
        "/latest/meta-data",
        ["http://169.254.169.254"],
      ),
    /HTTPS|SSRF/i,
  );

  assert.throws(
    () =>
      buildSafeProviderUrl(
        "https://127.0.0.1",
        "/v1/models",
        ["https://127.0.0.1"],
      ),
    /SSRF/i,
  );

  assert.throws(
    () =>
      buildSafeProviderUrl(
        "https://api.openai.com",
        "https://evil.example.com/steal",
        ["https://api.openai.com"],
      ),
    /relative path|Absolute URLs/i,
  );

  assert.throws(
    () =>
      buildSafeProviderUrl(
        "https://api.openai.com",
        "/v1/../../secret",
        ["https://api.openai.com"],
      ),
    /disallowed characters/i,
  );

  const reqWithUrl = new Request("http://localhost:3000/api/test", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      providerSlug: "openai",
      capabilityKey: "text",
      apiKey: DUMMY_KEY,
      url: "https://evil.example.com/steal",
    }),
  });

  const res = await handleTestPost(reqWithUrl, {
    checkRateLimit: async () => ({
      allowed: true,
      limit: 30,
      remaining: 29,
      retryAfterSeconds: 0,
      backend: "memory",
    }),
  });
  assert.equal(res.status, 400);
});

test("rate limiter blocks after 30 calls per window and route returns 429 with Retry-After", async () => {
  const limiter = new InMemorySlidingWindowLimiter(30, 10 * 60 * 1000);
  const t0 = 1_700_000_000_000;

  for (let i = 0; i < 30; i++) {
    const check = limiter.check("203.0.113.10", t0 + i * 1000);
    assert.equal(check.allowed, true);
  }

  const blocked = limiter.check("203.0.113.10", t0 + 31_000);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSeconds > 0);

  const afterWindow = limiter.check("203.0.113.10", t0 + 10 * 60 * 1000 + 1);
  assert.equal(afterWindow.allowed, true);

  const req = new Request("http://localhost:3000/api/test", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      providerSlug: "openai",
      capabilityKey: "text",
      apiKey: DUMMY_KEY,
    }),
  });

  const routeRes = await handleTestPost(req, {
    checkRateLimit: async () => blocked,
  });

  assert.equal(routeRes.status, 429);
  assert.ok(Number(routeRes.headers.get("Retry-After")) > 0);
});

test("integration test against mocked provider covers list_models selection, 404 fallback, no-redirect, and key redaction", async (t) => {
  let mode: "primary-ok" | "primary-404-fallback-ok" | "primary-500-no-fallback" | "leak-error" | "redirect" =
    "primary-ok";
  const observedPaths: string[] = [];
  let sawCorrectAuth = false;

  const server = http.createServer((req, res) => {
    observedPaths.push(`${req.method} ${req.url}`);
    if (req.headers.authorization === `Bearer ${DUMMY_KEY}`) {
      sawCorrectAuth = true;
    }

    if (req.url === "/v1beta/models" && req.method === "GET") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          models: [
            {
              name: "models/gemini-2.5-tts",
              supportedGenerationMethods: ["generateContent"],
            },
            {
              name: "models/gemini-3.5-flash-lite",
              supportedGenerationMethods: ["generateContent"],
            },
          ],
        }),
      );
      return;
    }

    if (req.url === "/v1beta/interactions" && req.method === "POST") {
      if (mode === "primary-ok") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            status: "completed",
            outputs: [{ type: "text", text: "Mock interactions reply OK." }],
          }),
        );
        return;
      }

      if (mode === "primary-404-fallback-ok") {
        res.writeHead(404, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            error: { message: "Interactions endpoint unavailable" },
          }),
        );
        return;
      }

      if (mode === "primary-500-no-fallback") {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: { message: "Upstream 500 boom" } }));
        return;
      }

      if (mode === "leak-error") {
        res.writeHead(401, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            error: {
              message: `Invalid credentials for token ${DUMMY_KEY} (sub=${DUMMY_KEY.slice(0, 10)})`,
              echoHeader: `Bearer ${DUMMY_KEY}`,
            },
          }),
        );
        return;
      }

      if (mode === "redirect") {
        res.writeHead(302, { Location: "https://evil.example.com/steal" });
        res.end();
        return;
      }
    }

    if (
      req.url === "/v1beta/models/gemini-3.5-flash-lite:generateContent" &&
      req.method === "POST"
    ) {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [{ text: "Mock legacy generateContent reply OK." }],
              },
            },
          ],
        }),
      );
      return;
    }

    res.writeHead(404, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: { message: "Not found" } }));
  });

  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve());
  });
  t.after(() => server.close());

  const { port } = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${port}`;
  const provider = makeProvider(baseUrl);
  const listCap = makeListModelsCap(provider.id);
  const textCap = makeTextCap(provider.id);

  // 1. Happy path via handleTestPost -> runs list_models -> selects gemini-3.5-flash-lite -> /v1beta/interactions PASS
  mode = "primary-ok";
  const postRes = await handleTestPost(
    new Request("http://localhost:3000/api/test", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        costConfirmed: true,
        providerSlug: provider.slug,
        capabilityKey: "text",
        apiKey: DUMMY_KEY,
        prompt: "Hello mock",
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
      loadCatalogBySlug: async () => ({
        provider,
        capabilities: [listCap, textCap],
      }),
      allowTestLocalhostHttp: true,
    },
  );
  assert.equal(postRes.status, 200);
  const okBody = await postRes.json();
  assert.equal(okBody.status, "PASS");
  assert.equal(okBody.modelUsed, "gemini-3.5-flash-lite");
  assert.equal(okBody.endpointUsed, "/v1beta/interactions");
  assert.equal(okBody.preview, "Mock interactions reply OK.");
  assert.equal(sawCorrectAuth, true);
  assert.deepEqual(observedPaths.slice(-2), [
    "GET /v1beta/models",
    "POST /v1beta/interactions",
  ]);

  // 2. 404 fallback -> /v1beta/models/{{model}}:generateContent
  observedPaths.length = 0;
  mode = "primary-404-fallback-ok";
  const fallbackResult = await executeCapabilityTest({
    provider,
    capability: textCap,
    listModelsCapability: listCap,
    apiKey: DUMMY_KEY,
    prompt: "Test fallback",
    allowTestLocalhostHttp: true,
  });
  assert.equal(fallbackResult.status, "PASS");
  assert.equal(
    fallbackResult.endpointUsed,
    "/v1beta/models/gemini-3.5-flash-lite:generateContent",
  );
  assert.match(fallbackResult.reason, /fallback.*404/i);
  assert.deepEqual(observedPaths, [
    "GET /v1beta/models",
    "POST /v1beta/interactions",
    "POST /v1beta/models/gemini-3.5-flash-lite:generateContent",
  ]);

  // 3. 500 does NOT trigger 404 fallback
  observedPaths.length = 0;
  mode = "primary-500-no-fallback";
  const fail500Result = await executeCapabilityTest({
    provider,
    capability: textCap,
    listModelsCapability: listCap,
    apiKey: DUMMY_KEY,
    allowTestLocalhostHttp: true,
  });
  assert.equal(fail500Result.status, "FAIL");
  assert.equal(fail500Result.httpStatus, 500);
  assert.deepEqual(observedPaths, [
    "GET /v1beta/models",
    "POST /v1beta/interactions",
  ]);

  // 4. Upstream echoes key in error JSON -> fully redacted
  mode = "leak-error";
  const leakResult = await executeCapabilityTest({
    provider,
    capability: textCap,
    listModelsCapability: listCap,
    apiKey: DUMMY_KEY,
    allowTestLocalhostHttp: true,
  });
  assert.equal(leakResult.status, "NO_ACCESS");
  const leakSerialized = JSON.stringify(leakResult);
  assert.equal(leakSerialized.includes(DUMMY_KEY), false);
  assert.equal(leakSerialized.includes("leak-check"), false);
  assert.equal(leakSerialized.includes("99887766"), false);

  // 5. Redirect is refused (manual redirect mode)
  mode = "redirect";
  const redirectResult = await executeCapabilityTest({
    provider,
    capability: textCap,
    listModelsCapability: listCap,
    apiKey: DUMMY_KEY,
    allowTestLocalhostHttp: true,
  });
  assert.equal(redirectResult.status, "FAIL");
  assert.equal(redirectResult.httpStatus, 302);
  assert.match(redirectResult.reason, /redirect/i);
});

test("engine handles Gemini array-wrapped errors, 20s timeouts, and 1 MB response cap", async () => {
  const provider = makeProvider("https://api.example.com");
  const textCap = makeTextCap(provider.id);

  // 1. Array-wrapped error message extraction (Gemini Interactions shape)
  const arrayErrorResult = await executeCapabilityTest({
    provider,
    capability: textCap,
    apiKey: DUMMY_KEY,
    fetchFn: async () =>
      new Response(
        JSON.stringify([
          { error: { code: 400, message: `API key not valid (${DUMMY_KEY})` } },
        ]),
        { status: 400, headers: { "Content-Type": "application/json" } },
      ),
  });
  assert.equal(arrayErrorResult.status, "FAIL");
  assert.equal(
    arrayErrorResult.reason,
    "Request failed with HTTP 400: API key not valid ([REDACTED])",
  );
  assert.equal(
    JSON.stringify(arrayErrorResult).includes(DUMMY_KEY),
    false,
  );

  // 2. Timeout mapping via TimeoutError
  const timeoutResult = await executeCapabilityTest({
    provider,
    capability: textCap,
    apiKey: DUMMY_KEY,
    fetchFn: async () => {
      const err = new Error("The operation was aborted due to timeout");
      err.name = "TimeoutError";
      throw err;
    },
  });
  assert.equal(timeoutResult.status, "TIMEOUT");
  assert.equal(timeoutResult.httpStatus, null);

  // 3. 1 MB response cap on oversized payload
  const bigChunk = new Uint8Array(700 * 1024).fill(97); // "a"
  const cappedResult = await executeCapabilityTest({
    provider,
    capability: textCap,
    apiKey: DUMMY_KEY,
    fetchFn: async () => {
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(bigChunk);
          controller.enqueue(bigChunk); // 1.4 MB total
          controller.close();
        },
      });
      return new Response(stream, { status: 200 });
    },
  });
  assert.equal(cappedResult.httpStatus, 200);
  const rawObj = cappedResult.rawResponseRedacted as {
    rawText: string;
    truncated: boolean;
  };
  assert.equal(rawObj.truncated, true);
  assert.equal(rawObj.rawText.length, 1024 * 1024);
});

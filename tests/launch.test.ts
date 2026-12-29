import assert from "node:assert/strict";
import http from "node:http";
import { once } from "node:events";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { parseCurlCommand } from "../src/lib/custom/curl-parser";
import { executeCustomRequest } from "../src/lib/custom/executor";
import { handleCustomPost } from "../src/lib/custom/route-handler";
import { verifyTurnstileToken } from "../src/lib/security/captcha";
import { collectSecrets } from "../src/lib/security/credentials";
import { buildCustomReport, serializeReport } from "../src/lib/report";
import { mapHttpStatusToResult } from "../src/lib/test-engine/status";
import {
  needsConsent,
  needsVerification,
  selectable,
} from "../src/lib/test-engine/policy";
import { CAPABILITIES_SEED, PROVIDERS_SEED } from "../supabase/seed-data";
import { ProviderTester } from "../src/components/provider-tester";

test("cURL imports custom API keys into the masked field and retains non-secret params", () => {
  const header = parseCurlCommand(
    "curl https://example.com -H 'X-Api-Key: dummyHeader123'",
  );
  assert.equal(header.authType, "api_key_header");
  assert.equal(header.authValue, "dummyHeader123");
  assert.deepEqual(header.headers, []);
  const query = parseCurlCommand(
    "curl 'https://example.com?api_key=demo%2Btoken&mode=view'",
  );
  assert.equal(query.authType, "query_param");
  assert.equal(query.authValue, "demo+token");
  assert.deepEqual(query.queryParams, [{ key: "mode", value: "view" }]);
  assert.throws(() =>
    parseCurlCommand("curl https://demo:example@example.com/"),
  );
});

test("custom response, preview, error, headers and report omit credentials even in echoed URLs", async (t) => {
  const values = [
    "fixtureAlpha123",
    "oceanSphere456",
    "query+Value789",
    "mockSecret012",
    "rainyDay345",
    "plainBody678",
  ];
  let mode = "json";
  const server = http.createServer((req, res) => {
    res.setHeader("X-Diagnostic", values[0]);
    res.setHeader("X-Auth-Token", values[4]);
    res.writeHead(401, { "Content-Type": "application/json" });
    if (mode === "partial") return res.end('{"access_token":"' + values[4]);
    res.end(
      JSON.stringify({
        url: req.url,
        echoed: req.headers["x-api-key"],
        meta: { access_token: values[4] },
        message: values.join(" "),
        vector: Array(64).fill(12345),
        safe: "visible",
      }),
    );
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => {
    server.close();
  });
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const input = {
    url: "http://127.0.0.1:" + address.port + "/?key=" + values[1],
    name: values[0],
    method: "POST" as const,
    authType: "none" as const,
    headers: [{ key: "X-Api-Key", value: values[0] }],
    queryParams: [{ key: "api_key", value: values[2] }],
    body: JSON.stringify({
      nested: { password: values[3], client_secret: values[5] },
    }),
  };
  for (mode of ["json", "partial"]) {
    const result = await executeCustomRequest({
      input,
      allowTestLocalhostHttp: true,
    });
    const report = serializeReport(buildCustomReport(result));
    for (const secret of values) {
      for (const output of [report, JSON.stringify(result)]) {
        assert.ok(
          !output.includes(secret) &&
            !output.includes(encodeURIComponent(secret)),
        );
      }
    }
    if (mode === "json") {
      assert.match(report, /64 numbers omitted/);
      assert.match(report, /visible/);
      assert.match(result.preview, /REDACTED/);
    } else assert.match(result.preview, /omitted/);
  }
});

test("export rechecks secrets, including encoded copies and sensitive response fields", () => {
  const key = "sample+123456";
  const text = serializeReport(
    {
      value: encodeURIComponent(key),
      nested: { access_token: "dummyResponse777" },
      base64: Buffer.from(key).toString("base64"),
      preview: '{"token":"dummyResponse777"}',
    },
    collectSecrets({ body: "client_secret=sample%2B123456" }),
  );
  for (const value of [
    key,
    encodeURIComponent(key),
    Buffer.from(key).toString("base64"),
    "dummyResponse777",
  ])
    assert.ok(!text.includes(value));
});

test("custom route refuses an unconfirmed request before any verification or network call", async () => {
  const response = await handleCustomPost(
    new Request("http://localhost/api/custom", {
      method: "POST",
      headers: {
        host: "localhost",
        origin: "http://localhost",
        "sec-fetch-site": "same-origin",
      },
      body: JSON.stringify({
        url: "https://example.com",
        method: "GET",
        authType: "none",
      }),
    }),
    { verifyCaptcha: async () => assert.fail("Unexpected verification") },
  );
  assert.equal(response.status, 400);
  assert.match(await response.text(), /Confirm/);
});

test("only unflagged discovery skips consent and expensive modes cannot opt out of verification", () => {
  for (const c of CAPABILITIES_SEED) {
    if (c.key !== "list_models") assert.ok(needsConsent(c));
    if (!c.path || !c.method) assert.ok(!selectable(c));
  }
  for (const key of [
    "embeddings",
    "tts",
    "image_generation",
    "video_generation",
  ])
    assert.ok(needsVerification({ key, cost_warning: false }));
  assert.equal(
    needsConsent({ key: "list_models", cost_warning: false }),
    false,
  );
  assert.equal(needsConsent({ key: "list_models", cost_warning: true }), true);
});

test("HTTP 429 never implies the key was accepted", () => {
  const mapped = mapHttpStatusToResult({
    httpStatus: 429,
    providerDetail: "unknown",
  });
  assert.equal(mapped.status, "RATE_LIMITED");
  assert.match(mapped.reason, /unconfirmed/i);
  assert.doesNotMatch(mapped.reason, /key is valid/i);
});

test("Turnstile outages fail closed and distinguish service failures from invalid tokens", async () => {
  for (const fetchFn of [
    async () => {
      throw Error("mock outage");
    },
    async () => new Response("", { status: 502 }),
    async () =>
      Response.json({ success: false, "error-codes": ["internal-error"] }),
  ]) {
    const result = await verifyTurnstileToken({
      nodeEnv: "production",
      token: "dummy",
      secretKey: "dummy",
      siteKey: "dummy",
      ip: "192.0.2.1",
      fetchFn,
    });
    assert.equal(result.ok, false);
    assert.equal(result.unavailable, true);
  }
});

test("directory-only providers do not solicit a credential", () => {
  const html = renderToStaticMarkup(
    createElement(ProviderTester, {
      provider: { ...PROVIDERS_SEED[0], id: "mock", created_at: "2026-01-01" },
      capabilities: [],
      samplePrompts: [],
      sampleAssets: [],
    }),
  );
  assert.match(html, /Directory only/);
  assert.doesNotMatch(html, /type="password"/);
});

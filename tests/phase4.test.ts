import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import test from "node:test";
import { verifyTurnstileToken } from "../src/lib/security/captcha";
import { InMemorySlidingWindowLimiter } from "../src/lib/security/rate-limit";
import { buildSafeProviderUrl } from "../src/lib/security/url-guard";
import type { Capability, Provider } from "../src/lib/supabase/types";
import {
  executeCapabilityTest,
  MAX_MEDIA_RESPONSE_BYTES,
  validateJobId,
} from "../src/lib/test-engine/engine";
import {
  detectMediaFromMagicBytes,
  validateGeneratedMediaBytes,
} from "../src/lib/test-engine/media";
import { handleTestPost } from "../src/lib/test-engine/route-handler";
import { handlePollStatusPost } from "../src/lib/test-engine/status-route-handler";

const DUMMY_KEY = ["sk", "phase4", "probe", "445566"].join("-");
const DUMMY_SERVICE_ROLE = ["sb", "secret", "phase4", "112233"].join("_");
const NOW = "2026-12-09T00:00:00.000Z";

function makePaddedBytes(magic: number[], totalLen = 256): Uint8Array {
  const out = new Uint8Array(totalLen);
  out.set(magic, 0);
  return out;
}

function makeProvider(baseUrl: string, allowedHosts: string[]): Provider {
  return {
    id: "44444444-4444-4444-4444-444444444444",
    slug: "mock-phase4",
    name: "Mock Phase 4",
    base_url: baseUrl,
    allowed_hosts: allowedHosts,
    aliases: [],
    category: [],
    auth_type: "bearer",
    auth_header_name: "Authorization",
    docs_url: "https://example.com/docs",
    free_offer_type: "api_access",
    free_offer_note: "Mock Phase 4",
    offer_status: "active",
    source_url: "https://example.com/source",
    last_verified: "2026-12-09",
    created_at: NOW,
  };
}

test("magic-byte validation detects PNG, JPEG, WAV, MP3, MP4 and rejects invalid payloads", () => {
  const realPng = new Uint8Array(
    fs.readFileSync(
      path.resolve(process.cwd(), "supabase/seed-assets/sample-image.png"),
    ),
  );
  const realWav = new Uint8Array(
    fs.readFileSync(
      path.resolve(process.cwd(), "supabase/seed-assets/sample-audio-10s.wav"),
    ),
  );
  const realMp4 = new Uint8Array(
    fs.readFileSync(
      path.resolve(process.cwd(), "supabase/seed-assets/sample-video-2s.mp4"),
    ),
  );

  assert.equal(validateGeneratedMediaBytes(realPng, "image").valid, true);
  assert.equal(validateGeneratedMediaBytes(realPng, "image").mime, "image/png");

  const jpegBytes = makePaddedBytes([0xff, 0xd8, 0xff, 0xe0]);
  assert.equal(validateGeneratedMediaBytes(jpegBytes, "image").mime, "image/jpeg");

  assert.equal(validateGeneratedMediaBytes(realWav, "audio").valid, true);
  assert.equal(validateGeneratedMediaBytes(realWav, "audio").mime, "audio/wav");

  const mp3Bytes = makePaddedBytes([0x49, 0x44, 0x33, 0x03]); // ID3
  assert.equal(validateGeneratedMediaBytes(mp3Bytes, "audio").mime, "audio/mpeg");

  assert.equal(validateGeneratedMediaBytes(realMp4, "video").valid, true);
  assert.equal(validateGeneratedMediaBytes(realMp4, "video").mime, "video/mp4");

  const fakeText = new TextEncoder().encode("not actually a png file ".repeat(10));
  assert.equal(detectMediaFromMagicBytes(fakeText).kind, null);
  assert.equal(validateGeneratedMediaBytes(fakeText, "image").valid, false);
  assert.equal(validateGeneratedMediaBytes(realPng, "audio").valid, false);
});

test("job-ID regex rejects URLs, path traversal, slashes, and oversized IDs; host allowlist enforces allowed_hosts", () => {
  assert.equal(validateJobId("int_abc123-XYZ"), "int_abc123-XYZ");
  assert.throws(() => validateJobId("https://evil.example/job/1"));
  assert.throws(() => validateJobId("../etc/passwd"));
  assert.throws(() => validateJobId("interactions/123"));
  assert.throws(() => validateJobId("id with spaces"));
  assert.throws(() => validateJobId("a".repeat(200)));

  const overrideUrl = buildSafeProviderUrl(
    "https://integrate.api.nvidia.com",
    "/v1/genai/black-forest-labs/flux.1-schnell",
    ["https://integrate.api.nvidia.com"],
    {
      targetHostOverride: "ai.api.nvidia.com",
      allowedHosts: ["integrate.api.nvidia.com", "ai.api.nvidia.com"],
    },
  );
  assert.equal(overrideUrl.hostname, "ai.api.nvidia.com");

  assert.throws(
    () =>
      buildSafeProviderUrl(
        "https://integrate.api.nvidia.com",
        "/v1/genai/flux",
        ["https://integrate.api.nvidia.com"],
        {
          targetHostOverride: "evil.example.com",
          allowedHosts: ["integrate.api.nvidia.com", "ai.api.nvidia.com"],
        },
      ),
    /allowed_hosts/i,
  );
});

test("costly-test rate limit (5/hr) and Turnstile CAPTCHA enforcement work accurately", async () => {
  // Dev bypass when env vars unset
  const devBypass = await verifyTurnstileToken({
    token: "",
    ip: "127.0.0.1",
    secretKey: "",
    siteKey: "",
    nodeEnv: "development",
  });
  assert.equal(devBypass.ok, true);
  assert.equal(devBypass.mode, "dev-bypass");

  // Enforced when configured -> missing token rejected
  const missingToken = await verifyTurnstileToken({
    token: "",
    ip: "127.0.0.1",
    secretKey: "turnstile-secret",
    siteKey: "turnstile-site",
    nodeEnv: "production",
  });
  assert.equal(missingToken.ok, false);
  assert.equal(missingToken.mode, "enforced");

  // Enforced -> mocked Cloudflare siteverify success
  const validToken = await verifyTurnstileToken({
    token: "valid-token",
    ip: "203.0.113.10",
    secretKey: "turnstile-secret",
    siteKey: "turnstile-site",
    fetchFn: async () =>
      new Response(JSON.stringify({ success: true }), { status: 200 }),
  });
  assert.equal(validToken.ok, true);

  // Costly rate limit (5 per hour per IP)
  const costlyLimiter = new InMemorySlidingWindowLimiter(5, 60 * 60 * 1000);
  const provider = makeProvider("https://api.example.com", ["api.example.com"]);
  const costlyImageCap: Capability = {
    id: "cap-img",
    provider_id: provider.id,
    key: "image_generation",
    label: "Image Generation",
    method: "POST",
    path: "/v1/images/generations",
    request_template: { model: "gpt-image-2.6-flare", prompt: "cube", n: 1 },
    success_rule: { status: [200], jsonHasNonEmptyArray: "data" },
    cost_warning: true,
    asset_type: null,
    async_job: false,
    poll_path: null,
    max_response_bytes: MAX_MEDIA_RESPONSE_BYTES,
    source_url: "https://example.com",
    confirmation_note: null,
    created_at: NOW,
  };

  // Without valid captcha token -> 400
  const noCaptchaRes = await handleTestPost(
    new Request("http://localhost:3000/api/test", {
      method: "POST",
      headers: {
        Host: "localhost:3000",
        Origin: "http://localhost:3000",
        "Sec-Fetch-Site": "same-origin",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        costConfirmed: true,
        providerSlug: provider.slug,
        capabilityKey: "image_generation",
        apiKey: DUMMY_KEY,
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
      checkCostlyRateLimit: async (ip) => costlyLimiter.check(ip),
      verifyCaptcha: async ({ token }) =>
        token
          ? { ok: true, mode: "enforced" }
          : { ok: false, mode: "enforced", reason: "CAPTCHA required." },
      loadCatalogBySlug: async () => ({
        provider,
        capabilities: [costlyImageCap],
      }),
    },
  );
  assert.equal(noCaptchaRes.status, 400);

  // 5 costly calls hit limit; 6th returns 429
  for (let i = 0; i < 4; i++) {
    costlyLimiter.check("127.0.0.1");
  }
  const rateBlockedRes = await handleTestPost(
    new Request("http://localhost:3000/api/test", {
      method: "POST",
      headers: {
        Host: "localhost:3000",
        Origin: "http://localhost:3000",
        "Sec-Fetch-Site": "same-origin",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        costConfirmed: true,
        providerSlug: provider.slug,
        capabilityKey: "image_generation",
        apiKey: DUMMY_KEY,
        captchaToken: "ok",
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
      checkCostlyRateLimit: async (ip) => costlyLimiter.check(ip),
      loadCatalogBySlug: async () => ({
        provider,
        capabilities: [costlyImageCap],
      }),
    },
  );
  assert.equal(rateBlockedRes.status, 429);
});

test("async poll flow (queued -> running -> done), embeddings check, and media cap >1MB to <=8MB vs >8MB truncation", async (t) => {
  const realMp4Base64 = fs
    .readFileSync(
      path.resolve(process.cwd(), "supabase/seed-assets/sample-video-2s.mp4"),
    )
    .toString("base64");

  let pollStage = 0;

  const server = http.createServer((req, res) => {
    if (req.url === "/v1beta/interactions" && req.method === "POST") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          id: "job_video_98765",
          status: "queued",
        }),
      );
      return;
    }

    if (
      req.url === "/v1beta/interactions/job_video_98765" &&
      req.method === "GET"
    ) {
      pollStage += 1;
      res.writeHead(200, { "Content-Type": "application/json" });
      if (pollStage === 1) {
        res.end(JSON.stringify({ id: "job_video_98765", status: "in_progress" }));
        return;
      }
      res.end(
        JSON.stringify({
          id: "job_video_98765",
          status: "completed",
          outputs: [{ type: "video", data: realMp4Base64 }],
        }),
      );
      return;
    }

    if (req.url === "/v1/embeddings" && req.method === "POST") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          data: [{ embedding: [0.12, -0.45, 0.88, 0.03] }],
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
  const provider = makeProvider(baseUrl, ["127.0.0.1"]);

  const videoCap: Capability = {
    id: "cap-vid",
    provider_id: provider.id,
    key: "video_generation",
    label: "Video Generation",
    method: "POST",
    path: "/v1beta/interactions",
    request_template: { model: "gemini-omni-1.2-flash", background: true },
    success_rule: {
      status: [200],
      jsonPathEquals: { path: "status", value: "completed" },
    },
    cost_warning: true,
    asset_type: null,
    async_job: true,
    poll_path: "/v1beta/interactions/{id}",
    max_response_bytes: MAX_MEDIA_RESPONSE_BYTES,
    max_wait_ms: 120000,
    job_id_pattern: "^[A-Za-z0-9_-]{4,128}$",
    source_url: "https://example.com",
    confirmation_note: null,
    created_at: NOW,
  };

  const embedCap: Capability = {
    id: "cap-emb",
    provider_id: provider.id,
    key: "embeddings",
    label: "Embeddings",
    method: "POST",
    path: "/v1/embeddings",
    request_template: { model: "text-embedding-3-small", input: "{{prompt}}" },
    success_rule: { status: [200], jsonHasNonEmptyArray: "data" },
    cost_warning: false,
    asset_type: null,
    async_job: false,
    poll_path: null,
    max_response_bytes: 1024 * 1024,
    source_url: "https://example.com",
    confirmation_note: null,
    created_at: NOW,
  };

  // 1. Embeddings pass
  const embRes = await executeCapabilityTest({
    provider,
    capability: embedCap,
    apiKey: DUMMY_KEY,
    allowTestLocalhostHttp: true,
  });
  assert.equal(embRes.status, "PASS");
  assert.match(embRes.preview, /4 dimensions/);

  // 2. Video start -> QUEUED -> Poll 1 RUNNING -> Poll 2 PASS
  const startRes = await executeCapabilityTest({
    provider,
    capability: videoCap,
    apiKey: DUMMY_KEY,
    extraSecrets: [DUMMY_SERVICE_ROLE],
    allowTestLocalhostHttp: true,
  });
  assert.equal(startRes.status, "QUEUED");
  assert.equal(startRes.jobId, "job_video_98765");

  const poll1Res = await handlePollStatusPost(
    new Request("http://localhost:3000/api/test/status", {
      method: "POST",
      headers: {
        Host: "localhost:3000",
        Origin: "http://localhost:3000",
        "Sec-Fetch-Site": "same-origin",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        providerSlug: provider.slug,
        capabilityKey: "video_generation",
        apiKey: DUMMY_KEY,
        jobId: "job_video_98765",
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
        capabilities: [videoCap, embedCap],
      }),
      extraSecrets: [DUMMY_SERVICE_ROLE],
      allowTestLocalhostHttp: true,
    },
  );
  assert.equal(poll1Res.status, 200);
  const poll1Body = await poll1Res.json();
  assert.equal(poll1Body.status, "RUNNING");

  const poll2Res = await handlePollStatusPost(
    new Request("http://localhost:3000/api/test/status", {
      method: "POST",
      headers: {
        Host: "localhost:3000",
        Origin: "http://localhost:3000",
        "Sec-Fetch-Site": "same-origin",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        providerSlug: provider.slug,
        capabilityKey: "video_generation",
        apiKey: DUMMY_KEY,
        jobId: "job_video_98765",
      }),
    }),
    {
      checkRateLimit: async () => ({
        allowed: true,
        limit: 30,
        remaining: 28,
        retryAfterSeconds: 0,
        backend: "memory",
      }),
      loadCatalogBySlug: async () => ({
        provider,
        capabilities: [videoCap, embedCap],
      }),
      extraSecrets: [DUMMY_SERVICE_ROLE],
      allowTestLocalhostHttp: true,
    },
  );
  const poll2Body = await poll2Res.json();
  assert.equal(poll2Body.status, "PASS");
  assert.equal(poll2Body.mediaPreview.mime, "video/mp4");

  // Poll rejects unsafe jobId traversal
  const badPollRes = await handlePollStatusPost(
    new Request("http://localhost:3000/api/test/status", {
      method: "POST",
      headers: {
        Host: "localhost:3000",
        Origin: "http://localhost:3000",
        "Sec-Fetch-Site": "same-origin",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        providerSlug: provider.slug,
        capabilityKey: "video_generation",
        apiKey: DUMMY_KEY,
        jobId: "../../secret",
      }),
    }),
    {
      checkRateLimit: async () => ({
        allowed: true,
        limit: 30,
        remaining: 27,
        retryAfterSeconds: 0,
        backend: "memory",
      }),
      loadCatalogBySlug: async () => ({
        provider,
        capabilities: [videoCap],
      }),
    },
  );
  assert.equal(badPollRes.status, 400);

  // 3. Media response between 1 MB and 8 MB passes, >8 MB is truncated safely
  const ttsCap: Capability = {
    id: "cap-tts",
    provider_id: provider.id,
    key: "tts",
    label: "TTS",
    method: "POST",
    path: "/v1/audio/speech",
    request_template: { model: "gpt-4o-mini-tts", input: "Hi" },
    success_rule: { status: [200], binaryMinBytes: 100 },
    cost_warning: true,
    asset_type: null,
    async_job: false,
    poll_path: null,
    max_response_bytes: MAX_MEDIA_RESPONSE_BYTES,
    source_url: "https://example.com",
    confirmation_note: null,
    created_at: NOW,
  };

  // 1.5 MB valid WAV binary -> PASS
  const wav15Mb = new Uint8Array(1_500_000);
  wav15Mb.set([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x41, 0x56, 0x45], 0);
  const media15Res = await executeCapabilityTest({
    provider,
    capability: ttsCap,
    apiKey: DUMMY_KEY,
    allowTestLocalhostHttp: true,
    fetchFn: async () =>
      new Response(wav15Mb, {
        status: 200,
        headers: { "Content-Type": "audio/wav" },
      }),
  });
  assert.equal(media15Res.status, "PASS");
  assert.equal(media15Res.mediaPreview?.byteLength, 1_500_000);
  assert.equal(media15Res.mediaPreview?.dataUrl, null); // >200KB omitted inline

  // >8 MB binary -> safely truncated and fails cap check
  const wav9Mb = new Uint8Array(9 * 1024 * 1024);
  wav9Mb.set([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x41, 0x56, 0x45], 0);
  const media9Res = await executeCapabilityTest({
    provider,
    capability: ttsCap,
    apiKey: DUMMY_KEY,
    allowTestLocalhostHttp: true,
    fetchFn: async () =>
      new Response(wav9Mb, {
        status: 200,
        headers: { "Content-Type": "audio/wav" },
      }),
  });
  assert.equal(media9Res.status, "FAIL");
  assert.match(media9Res.reason, /exceeded 8 MB/i);
});

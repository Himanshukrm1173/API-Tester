import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import test from "node:test";
import { checkSameOriginRequest } from "../src/lib/security/origin-guard";
import {
  extractClientIp,
  warnIfUpstashMissingInProduction,
} from "../src/lib/security/rate-limit";
import type { Capability, Provider } from "../src/lib/supabase/types";
import {
  type EngineAssetInput,
  executeCapabilityTest,
} from "../src/lib/test-engine/engine";
import { handleTestPost } from "../src/lib/test-engine/route-handler";
import {
  compareTranscript,
  STT_TRANSCRIPT_MATCH_THRESHOLD,
} from "../src/lib/test-engine/transcript";

const DUMMY_API_KEY = ["sk", "phase3", "probe", "887766"].join("-");
const DUMMY_SERVICE_ROLE = ["sb", "secret", "service", "mock", "334455"].join(
  "_",
);
const NOW = "2026-12-09T00:00:00.000Z";

const EXPECTED_SPEECH =
  "Hello. This is a ten second audio test sample for speech to text verification. Today we are testing audio transcription.";

function loadLocalAssetBytes(relPath: string): Uint8Array {
  const abs = path.resolve(process.cwd(), relPath);
  return new Uint8Array(fs.readFileSync(abs));
}

function makeProvider(
  slug: string,
  baseUrl: string,
  authType: "bearer" | "api_key_header" = "bearer",
  authHeaderName = "Authorization",
): Provider {
  return {
    id: "33333333-3333-3333-3333-333333333333",
    slug,
    name: `Mock ${slug}`,
    base_url: baseUrl,
    allowed_hosts: [],
    aliases: [],
    category: [],
    auth_type: authType,
    auth_header_name: authHeaderName,
    docs_url: "https://example.com/docs",
    free_offer_type: "api_access",
    free_offer_note: "Mock test",
    offer_status: "active",
    source_url: "https://example.com/source",
    last_verified: "2026-12-09",
    created_at: NOW,
  };
}

test("compareTranscript verifies match, number normalization, partial overlap, empty, and unrelated transcripts", () => {
  const exact = compareTranscript(EXPECTED_SPEECH, EXPECTED_SPEECH);
  assert.equal(exact.passed, true);
  assert.equal(exact.overlapRatio, 1);
  assert.equal(exact.threshold, STT_TRANSCRIPT_MATCH_THRESHOLD);

  const numericNormalized = compareTranscript(
    EXPECTED_SPEECH,
    "Hello! This is a 10-second audio test sample for speech-to-text verification. Today we are testing audio transcription.",
  );
  assert.equal(numericNormalized.passed, true);
  assert.equal(numericNormalized.overlapRatio, 1);

  const partialAbove60 = compareTranscript(
    EXPECTED_SPEECH,
    "Hello this is a ten second audio test sample for speech to text verification.",
  );
  assert.equal(partialAbove60.passed, true);
  assert.ok(partialAbove60.overlapRatio >= 0.6);

  const partialTooShort = compareTranscript(EXPECTED_SPEECH, "Hello world");
  assert.equal(partialTooShort.passed, false);
  assert.ok(partialTooShort.overlapRatio < 0.6);

  const empty = compareTranscript(EXPECTED_SPEECH, "   ");
  assert.equal(empty.passed, false);
  assert.equal(empty.overlapRatio, 0);

  const unrelated = compareTranscript(
    EXPECTED_SPEECH,
    "The quick brown fox jumps over the lazy dog near the river bank.",
  );
  assert.equal(unrelated.passed, false);
  assert.ok(unrelated.overlapRatio < 0.6);
});

test("extractClientIp ignores spoofed x-forwarded-for and trusts Vercel headers; production Upstash warning fires once", () => {
  const spoofedHeaders = new Headers({
    "x-forwarded-for": "198.51.100.77, 10.0.0.1",
  });
  assert.equal(extractClientIp(spoofedHeaders), "127.0.0.1");

  const vercelRealIpHeaders = new Headers({
    "x-forwarded-for": "198.51.100.77",
    "x-real-ip": "203.0.113.42",
  });
  assert.equal(extractClientIp(vercelRealIpHeaders), "203.0.113.42");

  const vercelForwardedHeaders = new Headers({
    "x-vercel-forwarded-for": "198.51.100.12",
  });
  assert.equal(extractClientIp(vercelForwardedHeaders), "198.51.100.12");

  const warnings: string[] = [];
  const emittedInProd = warnIfUpstashMissingInProduction({
    nodeEnv: "production",
    upstashUrl: "",
    upstashToken: "",
    warnFn: (msg) => warnings.push(msg),
    forceCheck: true,
  });
  assert.equal(emittedInProd, true);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /Upstash Redis/i);

  const emittedWhenConfigured = warnIfUpstashMissingInProduction({
    nodeEnv: "production",
    upstashUrl: "https://example.upstash.io",
    upstashToken: "token",
    warnFn: (msg) => warnings.push(msg),
    forceCheck: true,
  });
  assert.equal(emittedWhenConfigured, false);
});

test("same-origin guard blocks cross-site requests with 403 and allows same-origin requests", async () => {
  const sameOriginReq = new Request("http://localhost:3000/api/test", {
    method: "POST",
    headers: {
      Host: "localhost:3000",
      Origin: "http://localhost:3000",
      "Sec-Fetch-Site": "same-origin",
    },
  });
  assert.equal(checkSameOriginRequest(sameOriginReq).allowed, true);

  const crossOriginReq = new Request("http://localhost:3000/api/test", {
    method: "POST",
    headers: {
      Host: "localhost:3000",
      Origin: "https://evil.example.com",
      "Sec-Fetch-Site": "cross-site",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      providerSlug: "openai",
      capabilityKey: "text",
      apiKey: DUMMY_API_KEY,
    }),
  });
  const resCross = await handleTestPost(crossOriginReq);
  assert.equal(resCross.status, 403);

  const sameSiteSubdomainReq = new Request("http://localhost:3000/api/test", {
    method: "POST",
    headers: {
      Host: "localhost:3000",
      Origin: "http://localhost:3000",
      "Sec-Fetch-Site": "same-site",
    },
  });
  const resSameSite = await handleTestPost(sameSiteSubdomainReq);
  assert.equal(resSameSite.status, 403);

  const nullOriginReq = new Request("http://localhost:3000/api/test", {
    method: "POST",
    headers: {
      Host: "localhost:3000",
      Origin: "null",
    },
  });
  const resNullOrigin = await handleTestPost(nullOriginReq);
  assert.equal(resNullOrigin.status, 403);

  // Client request body > 16 KB must still be rejected with 413
  const hugeClientBodyReq = new Request("http://localhost:3000/api/test", {
    method: "POST",
    headers: {
      Host: "localhost:3000",
      Origin: "http://localhost:3000",
      "Sec-Fetch-Site": "same-origin",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      providerSlug: "openai",
      capabilityKey: "text",
      apiKey: DUMMY_API_KEY,
      prompt: "x".repeat(20_000),
    }),
  });
  const resOversized = await handleTestPost(hugeClientBodyReq, {
    checkRateLimit: async () => ({
      allowed: true,
      limit: 30,
      remaining: 29,
      retryAfterSeconds: 0,
      backend: "memory",
    }),
  });
  assert.equal(resOversized.status, 413);
});

test("integration tests cover Vision base64/data-url, STT multipart upload, transcript pass/fail, and secret redaction", async (t) => {
  let sttScenario: "match" | "unrelated" | "empty" | "leak-secrets" = "match";
  let lastMultipartContentType = "";
  let lastMultipartBodyText = "";
  let lastVisionBodyJson: Record<string, unknown> | null = null;

  const imageBytes = loadLocalAssetBytes("supabase/seed-assets/sample-image.png");
  const audioBytes = loadLocalAssetBytes(
    "supabase/seed-assets/sample-audio-10s.wav",
  );

  const imageAsset: EngineAssetInput = {
    type: "image",
    mime: "image/png",
    durationSec: null,
    description: "512x384 color bars",
    expectedText: "Vertical color bars and checkerboard pattern.",
    bytes: imageBytes,
  };

  const audioAsset: EngineAssetInput = {
    type: "audio",
    mime: "audio/wav",
    durationSec: 10,
    description: "10s English speech clip",
    expectedText: EXPECTED_SPEECH,
    bytes: audioBytes,
  };

  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      const rawBuf = Buffer.concat(chunks);

      if (req.url === "/v1beta/models" && req.method === "GET") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            models: [
              {
                name: "models/gemini-3.5-flash-lite",
                supportedGenerationMethods: ["generateContent"],
              },
            ],
          }),
        );
        return;
      }

      if (
        req.url === "/v1beta/models/gemini-3.5-flash-lite:generateContent" &&
        req.method === "POST"
      ) {
        lastVisionBodyJson = JSON.parse(rawBuf.toString("utf8")) as Record<
          string,
          unknown
        >;
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: "The image shows synthetic vertical color bars with a diagonal rainbow stripe and a checkerboard pattern.",
                    },
                  ],
                },
              },
            ],
          }),
        );
        return;
      }

      if (req.url === "/speech-to-text" && req.method === "POST") {
        lastMultipartContentType = String(req.headers["content-type"] ?? "");
        lastMultipartBodyText = rawBuf.toString("latin1");

        if (sttScenario === "leak-secrets") {
          res.writeHead(500, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              error: {
                message: `Leak attempt: apiKey=${DUMMY_API_KEY} serviceRole=${DUMMY_SERVICE_ROLE}`,
                sub: DUMMY_SERVICE_ROLE.slice(0, 12),
              },
            }),
          );
          return;
        }

        const transcript =
          sttScenario === "match"
            ? EXPECTED_SPEECH
            : sttScenario === "unrelated"
              ? "Bananas and pineapples on Tuesday morning."
              : "   ";

        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            transcript,
            language_code: "en-IN",
          }),
        );
        return;
      }

      res.writeHead(404, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: { message: "Not found" } }));
    });
  });

  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve());
  });
  t.after(() => server.close());

  const { port } = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${port}`;
  const provider = makeProvider(
    "mock-multimodal",
    baseUrl,
    "api_key_header",
    "x-goog-api-key",
  );

  const listModelsCap: Capability = {
    id: "cap-list",
    provider_id: provider.id,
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
    source_url: "https://example.com",
    confirmation_note: null,
    fallback_endpoints: null,
    model_selection: {
      items_path: "models",
      id_field: "name",
      strip_prefix: "models/",
    },
    created_at: NOW,
  };

  const visionCap: Capability = {
    id: "cap-vision",
    provider_id: provider.id,
    key: "vision",
    label: "Vision",
    method: "POST",
    path: "/v1beta/models/{{model}}:generateContent",
    request_template: {
      contents: [
        {
          parts: [
            { text: "Describe this image in one sentence." },
            {
              inlineData: {
                mimeType: "{{asset_mime}}",
                data: "{{asset_base64}}",
              },
            },
          ],
        },
      ],
    },
    success_rule: {
      status: [200],
      jsonPathExists: "candidates[0].content.parts[0].text",
    },
    cost_warning: false,
    asset_type: "image",
    async_job: false,
    poll_path: null,
    source_url: "https://example.com",
    confirmation_note: null,
    fallback_endpoints: null,
    model_selection: {
      default_model: "gemini-3.5-flash-lite",
      preferred_models: ["gemini-3.5-flash-lite"],
      require_method: "generateContent",
    },
    created_at: NOW,
  };

  const sttCap: Capability = {
    id: "cap-stt",
    provider_id: provider.id,
    key: "stt",
    label: "Speech-to-Text",
    method: "POST",
    path: "/speech-to-text",
    request_template: {
      contentType: "multipart/form-data",
      fileField: "file",
      fields: { model: "saaras:v4", mode: "transcribe" },
    },
    success_rule: { status: [200], jsonPathExists: "transcript" },
    cost_warning: false,
    asset_type: "audio",
    async_job: false,
    poll_path: null,
    source_url: "https://example.com",
    confirmation_note: null,
    fallback_endpoints: null,
    model_selection: {
      default_model: "saaras:v4",
      preferred_models: ["saaras:v4"],
      include_prefixes: ["saaras:"],
    },
    created_at: NOW,
  };

  // 1. Base64 Vision test via handleTestPost
  const visionRes = await handleTestPost(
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
        capabilityKey: "vision",
        apiKey: DUMMY_API_KEY,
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
        capabilities: [listModelsCap, visionCap, sttCap],
      }),
      loadAsset: async () => imageAsset,
      extraSecrets: [DUMMY_SERVICE_ROLE],
      allowTestLocalhostHttp: true,
    },
  );
  assert.equal(visionRes.status, 200);
  const visionBody = await visionRes.json();
  assert.equal(visionBody.status, "PASS");
  assert.equal(visionBody.modelUsed, "gemini-3.5-flash-lite");
  assert.match(visionBody.preview, /synthetic vertical color bars/i);
  assert.ok(lastVisionBodyJson);
  const serializedVisionReq = JSON.stringify(lastVisionBodyJson);
  assert.equal(
    serializedVisionReq.includes(Buffer.from(imageBytes).toString("base64")),
    true,
  );

  // 2. Multipart STT PASS test (real ~320 KB WAV bytes uploaded over multipart/form-data)
  sttScenario = "match";
  const sttPassRes = await handleTestPost(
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
        capabilityKey: "stt",
        apiKey: DUMMY_API_KEY,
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
        capabilities: [listModelsCap, visionCap, sttCap],
      }),
      loadAsset: async () => audioAsset,
      extraSecrets: [DUMMY_SERVICE_ROLE],
      allowTestLocalhostHttp: true,
    },
  );
  assert.equal(sttPassRes.status, 200);
  const sttPassBody = await sttPassRes.json();
  assert.equal(sttPassBody.status, "PASS");
  assert.equal(sttPassBody.modelUsed, "saaras:v4");
  assert.equal(sttPassBody.expectedText, EXPECTED_SPEECH);
  assert.equal(sttPassBody.receivedTranscript, EXPECTED_SPEECH);
  assert.equal(sttPassBody.transcriptOverlap, 1);
  assert.match(lastMultipartContentType, /^multipart\/form-data;\s*boundary=/i);
  assert.equal(lastMultipartBodyText.includes('name="model"'), true);
  assert.equal(lastMultipartBodyText.includes("saaras:v4"), true);
  assert.equal(lastMultipartBodyText.includes("RIFF"), true);

  // 3. Multipart STT unrelated transcript -> FAIL with explicit reason
  sttScenario = "unrelated";
  const sttMismatch = await executeCapabilityTest({
    provider,
    capability: sttCap,
    asset: audioAsset,
    apiKey: DUMMY_API_KEY,
    extraSecrets: [DUMMY_SERVICE_ROLE],
    allowTestLocalhostHttp: true,
  });
  assert.equal(sttMismatch.status, "FAIL");
  assert.equal(sttMismatch.httpStatus, 200);
  assert.match(sttMismatch.reason, /responded but transcript did not match/i);

  // 4. Multipart STT empty transcript -> FAIL
  sttScenario = "empty";
  const sttEmpty = await executeCapabilityTest({
    provider,
    capability: sttCap,
    asset: audioAsset,
    apiKey: DUMMY_API_KEY,
    extraSecrets: [DUMMY_SERVICE_ROLE],
    allowTestLocalhostHttp: true,
  });
  assert.equal(sttEmpty.status, "FAIL");
  assert.match(sttEmpty.reason, /responded but transcript did not match/i);

  // 5. Upstream echoes BOTH API key and service role key -> fully redacted
  sttScenario = "leak-secrets";
  const leakCheck = await executeCapabilityTest({
    provider,
    capability: sttCap,
    asset: audioAsset,
    apiKey: DUMMY_API_KEY,
    extraSecrets: [DUMMY_SERVICE_ROLE],
    allowTestLocalhostHttp: true,
  });
  assert.equal(leakCheck.status, "FAIL");
  const leakText = JSON.stringify(leakCheck);
  assert.equal(leakText.includes(DUMMY_API_KEY), false);
  assert.equal(leakText.includes(DUMMY_SERVICE_ROLE), false);
  assert.equal(leakText.includes("334455"), false);
  assert.equal(leakText.includes("[REDACTED]"), true);
});

import test from "node:test";
import assert from "node:assert/strict";
import { redactUnknown } from "../src/lib/security/redaction";
import {
  evaluateSuccessRule,
  executeCapabilityTest,
} from "../src/lib/test-engine/engine";
import type { Capability, Provider } from "../src/lib/supabase/types";

const NOW = "2026-12-10T00:00:00Z";
const FAKE_NVAPI = ["nvapi", "dummy", "test", "key", "000111222333"].join("-");
const FAKE_NVAPI_REDACT = ["nvapi", "abc1234567890XYZ987654"].join("-");
const FAKE_SK = ["sk", "proj", "abc1234567890XYZ987654"].join("-");
const FAKE_AIZA = ["AIza", "SyDummyGoogleKeyForRedactionTest123"].join("");
const FAKE_BEARER = ["Bearer", "superSecretBearerTokenValue123"].join(" ");

function makeNvidiaProvider(): Provider {
  return {
    id: "99999999-9999-9999-9999-999999999999",
    slug: "nvidia-nim",
    name: "NVIDIA NIM",
    aliases: ["nvidia", "nim"],
    category: ["llm", "embeddings"],
    base_url: "https://integrate.api.nvidia.com",
    allowed_hosts: ["integrate.api.nvidia.com"],
    auth_type: "bearer",
    auth_header_name: "Authorization",
    docs_url: "https://docs.api.nvidia.com/nim/reference/llm-apis",
    free_offer_type: "api_access",
    free_offer_note: "NVIDIA Developer Program",
    offer_status: "active",
    source_url: "https://docs.api.nvidia.com/nim/reference/llm-apis",
    last_verified: "2026-12-10",
    created_at: NOW,
  };
}

function makeReasoningCap(): Capability {
  return {
    id: "99999999-9999-9999-9999-999999999901",
    provider_id: "99999999-9999-9999-9999-999999999999",
    key: "reasoning",
    label: "Reasoning (Chat Completions)",
    method: "POST",
    path: "/v1/chat/completions",
    request_template: {
      model: "{{model}}",
      messages: [{ role: "user", content: "{{prompt}}" }],
      max_tokens: 2048,
      stream: false,
    },
    success_rule: {
      status: [200],
      jsonPathExistsAny: [
        "choices[0].message.content",
        "choices[0].message.reasoning_content",
      ],
    },
    cost_warning: false,
    asset_type: null,
    async_job: false,
    poll_path: null,
    host: null,
    max_response_bytes: 1024 * 1024,
    max_wait_ms: null,
    job_id_pattern: null,
    fallback_endpoints: null,
    model_selection: {
      default_model: "nvidia/nemotron-3.5-super-vl-120b-a12b",
    },
    source_url: "https://docs.api.nvidia.com/nim/reference/llm-apis",
    confirmation_note: null,
    created_at: NOW,
  };
}

test("NVIDIA NIM: content=null with reasoning_content and finish_reason=length returns PASS", async () => {
  const result = await executeCapabilityTest({
    provider: makeNvidiaProvider(),
    capability: makeReasoningCap(),
    apiKey: FAKE_NVAPI,
    prompt: "Explain quantum tunneling briefly.",
    fetchFn: async () =>
      new Response(
        JSON.stringify({
          id: "cmpl-1",
          choices: [
            {
              index: 0,
              finish_reason: "length",
              message: {
                role: "assistant",
                content: null,
                reasoning_content: "Step 1: consider the potential barrier...",
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
  });

  assert.equal(result.status, "PASS");
  assert.equal(
    result.reason,
    "Key works. Model hit the token limit before finishing; raise max_tokens for full output.",
  );
  assert.ok(result.preview.includes("potential barrier"));
});

test("evaluateSuccessRule: jsonPathExistsAny fails when all listed paths are empty or null", () => {
  const rule = {
    status: [200],
    jsonPathExistsAny: [
      "choices[0].message.content",
      "choices[0].message.reasoning_content",
    ],
  };

  assert.equal(
    evaluateSuccessRule(
      rule,
      200,
      { choices: [{ message: { content: null, reasoning_content: "" } }] },
      128,
    ),
    false,
  );

  assert.equal(
    evaluateSuccessRule(
      rule,
      200,
      { choices: [{ message: { content: null, reasoning_content: "ok" } }] },
      128,
    ),
    true,
  );
});

test("NVIDIA NIM: HTTP 200 with empty content and empty reasoning_content returns readable short FAIL reason", async () => {
  const result = await executeCapabilityTest({
    provider: makeNvidiaProvider(),
    capability: makeReasoningCap(),
    apiKey: FAKE_NVAPI,
    fetchFn: async () =>
      new Response(
        JSON.stringify({
          id: "cmpl-empty",
          choices: [
            {
              index: 0,
              finish_reason: "length",
              message: { role: "assistant", content: null, reasoning_content: null },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
  });

  assert.equal(result.status, "FAIL");
  assert.equal(
    result.reason,
    "HTTP 200 but no usable output (content empty, finish_reason=length).",
  );
  assert.ok(result.rawResponseRedacted !== null);
});

test("NVIDIA NIM: HTTP 410 returns FAIL with provider detail, and HTTP 401 returns NO_ACCESS", async () => {
  const res410 = await executeCapabilityTest({
    provider: makeNvidiaProvider(),
    capability: makeReasoningCap(),
    apiKey: FAKE_NVAPI,
    fetchFn: async () =>
      new Response(
        JSON.stringify({
          detail: "Model reached end of life and is no longer available.",
        }),
        { status: 410, headers: { "Content-Type": "application/json" } },
      ),
  });
  assert.equal(res410.status, "FAIL");
  assert.match(res410.reason, /HTTP 410/);
  assert.match(res410.reason, /end of life/);

  const res401 = await executeCapabilityTest({
    provider: makeNvidiaProvider(),
    capability: makeReasoningCap(),
    apiKey: FAKE_NVAPI,
    fetchFn: async () =>
      new Response(
        JSON.stringify({ error: { message: "Invalid API key." } }),
        { status: 401, headers: { "Content-Type": "application/json" } },
      ),
  });
  assert.equal(res401.status, "NO_ACCESS");
});

test("Redaction masks Bearer, sk-, nvapi-, and AIza tokens in raw response", () => {
  const payload = {
    authHeader: FAKE_BEARER,
    openaiKey: FAKE_SK,
    nvidiaKey: FAKE_NVAPI_REDACT,
    geminiKey: FAKE_AIZA,
  };
  const redacted = redactUnknown(payload, FAKE_NVAPI_REDACT);
  const serialized = JSON.stringify(redacted);

  assert.equal(serialized.includes("superSecretBearerTokenValue123"), false);
  assert.equal(serialized.includes(FAKE_SK), false);
  assert.equal(serialized.includes(FAKE_NVAPI_REDACT), false);
  assert.equal(serialized.includes(FAKE_AIZA), false);
});

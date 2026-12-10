import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  buildCustomReport,
  buildProviderReport,
  serializeReport,
} from "../src/lib/report";
import { redactUnknown } from "../src/lib/security/redaction";

test("Copy report: buildProviderReport produces identical JSON for Download and Copy and strips media dataUrls", () => {
  const provider = {
    slug: "nvidia-nim",
    name: "NVIDIA NIM",
    base_url: "https://integrate.api.nvidia.com",
  };
  const results = [
    {
      capability: "text",
      status: "PASS",
      httpStatus: 200,
      latencyMs: 320,
      modelUsed: "nvidia/nemotron-3.5-lightning-30b-a3b",
      endpointUsed: "https://integrate.api.nvidia.com/v1/chat/completions",
      preview: "Hello world",
      reason: "Capability verified with HTTP 200.",
      rawResponseRedacted: { ok: true },
      mediaPreview: null,
    },
    {
      capability: "image_generation",
      status: "PASS",
      httpStatus: 200,
      latencyMs: 950,
      modelUsed: "mock-image",
      endpointUsed: "https://integrate.api.nvidia.com/v1/images",
      preview: "Image generated",
      reason: "Image verified.",
      rawResponseRedacted: { ok: true },
      mediaPreview: {
        mime: "image/png",
        byteLength: 4096,
        dataUrl: "data:image/png;base64,AAAA",
      },
    },
  ];

  const fixedTimestamp = "2026-12-10T12:00:00.000Z";
  const forDownload = buildProviderReport(provider, results, fixedTimestamp);
  const forCopy = buildProviderReport(provider, results, fixedTimestamp);

  assert.deepEqual(forCopy, forDownload);

  const jsonText = serializeReport(forCopy);
  const parsed = JSON.parse(jsonText) as {
    exportedAt: string;
    provider: typeof provider;
    results: Array<Record<string, unknown>>;
  };

  assert.equal(parsed.exportedAt, fixedTimestamp);
  assert.equal(parsed.provider.slug, "nvidia-nim");
  assert.equal(parsed.results.length, 2);
  assert.equal(parsed.results[0]?.capability, "text");
  assert.equal(parsed.results[1]?.capability, "image_generation");
  assert.equal("mediaPreview" in parsed.results[1]!, false);
  assert.deepEqual(parsed.results[1]?.mediaSummary, {
    mime: "image/png",
    byteLength: 4096,
  });
});

test("Copy report: buildCustomReport produces valid JSON and masks runtime fake keys via redaction", () => {
  const fakeSk = ["sk", "proj", "abc1234567890XYZ987654"].join("-");
  const fakeNvapi = ["nvapi", "abc1234567890XYZ987654"].join("-");
  const fakeAiza = ["AIza", "SyDummyGoogleKeyForReportTest123"].join("");
  const fakeBearer = ["Bearer", "superSecretBearerTokenValue123"].join(" ");

  const rawRedacted = redactUnknown(
    {
      authorization: fakeBearer,
      openai: fakeSk,
      nvidia: fakeNvapi,
      google: fakeAiza,
    },
    fakeNvapi,
    [fakeSk, fakeAiza],
  );

  const report = buildCustomReport(
    {
      status: "PASS",
      httpStatus: 200,
      latencyMs: 120,
      rawResponseRedacted: rawRedacted,
    },
    "2026-12-10T12:00:00.000Z",
  );

  const serialized = serializeReport(report);
  const parsed = JSON.parse(serialized) as {
    exportedAt: string;
    result: { status: string; rawResponseRedacted: unknown };
  };

  assert.equal(parsed.result.status, "PASS");
  assert.equal(serialized.includes("superSecretBearerTokenValue123"), false);
  assert.equal(serialized.includes(fakeSk), false);
  assert.equal(serialized.includes(fakeNvapi), false);
  assert.equal(serialized.includes(fakeAiza), false);
});

test("Copy report: UI components share report builder, disable Copy when empty, and announce via aria-live", () => {
  const providerSrc = fs.readFileSync(
    path.resolve(process.cwd(), "src/components/provider-tester.tsx"),
    "utf8",
  );
  assert.ok(providerSrc.includes("buildProviderReport"));
  assert.ok(providerSrc.includes("copyTextToClipboard"));
  assert.ok(providerSrc.includes("disabled={orderedResults.length === 0}"));
  assert.ok(providerSrc.includes('aria-live="polite"'));

  const customSrc = fs.readFileSync(
    path.resolve(process.cwd(), "src/components/custom-api-tester.tsx"),
    "utf8",
  );
  assert.ok(customSrc.includes("buildCustomReport"));
  assert.ok(customSrc.includes("copyTextToClipboard"));
  assert.ok(customSrc.includes("disabled={!result}"));
  assert.ok(customSrc.includes('aria-live="polite"'));
});

test("Copy report: shrinks numeric arrays >32 items in exported reports while keeping <=32 arrays intact", () => {
  const largeEmbedding = Array.from({ length: 2048 }, (_, idx) => idx * 0.001);
  const shortArray32 = Array.from({ length: 32 }, (_, idx) => idx);
  const provider = {
    slug: "nvidia-nim",
    name: "NVIDIA NIM",
    base_url: "https://integrate.api.nvidia.com",
  };
  const results = [
    {
      capability: "embeddings",
      status: "PASS",
      httpStatus: 200,
      latencyMs: 98,
      modelUsed: "nvidia/nemotron-3.5-embed-1b",
      endpointUsed: "https://integrate.api.nvidia.com/v1/embeddings",
      preview: "Embedding vector returned (2048 dimensions).",
      reason: "Embeddings verified (2048 numeric dimensions).",
      rawResponseRedacted: {
        data: [{ embedding: largeEmbedding, short: shortArray32 }],
      },
      mediaPreview: null,
    },
  ];

  const rawJsonLength = JSON.stringify(results).length;
  const fixedTs = "2026-12-10T14:00:00.000Z";
  const forDownload = buildProviderReport(provider, results, fixedTs);
  const forCopy = buildProviderReport(provider, results, fixedTs);

  assert.deepEqual(forCopy, forDownload);
  const serialized = serializeReport(forCopy);
  assert.ok(serialized.includes("[2048 numbers omitted]"));
  assert.ok(
    serialized.length < rawJsonLength / 5,
    `Expected compacted report (${serialized.length}) to be far smaller than raw (${rawJsonLength})`,
  );

  const parsed = JSON.parse(serialized) as {
    results: Array<{
      rawResponseRedacted: { data: Array<{ embedding: string; short: number[] }> };
    }>;
  };
  assert.equal(
    parsed.results[0]?.rawResponseRedacted.data[0]?.embedding,
    "[2048 numbers omitted]",
  );
  assert.deepEqual(
    parsed.results[0]?.rawResponseRedacted.data[0]?.short,
    shortArray32,
  );
  // Original in-memory UI object must not be mutated
  assert.equal(Array.isArray(results[0]!.rawResponseRedacted.data[0]!.embedding), true);

  // Custom report also compacts large numeric arrays
  const customReport = buildCustomReport(
    {
      status: "PASS",
      rawResponseRedacted: { vector: largeEmbedding, short: [1, 2, 3] },
    },
    fixedTs,
  );
  assert.equal(
    (customReport.result as { rawResponseRedacted: { vector: string } })
      .rawResponseRedacted.vector,
    "[2048 numbers omitted]",
  );
  assert.deepEqual(
    (customReport.result as { rawResponseRedacted: { short: number[] } })
      .rawResponseRedacted.short,
    [1, 2, 3],
  );
});

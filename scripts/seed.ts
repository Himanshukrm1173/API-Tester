import { createClient } from "@supabase/supabase-js";
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import {
  CAPABILITIES_SEED,
  PROVIDERS_SEED,
  SAMPLE_PROMPTS_SEED,
  TEST_ASSETS_SEED,
} from "../supabase/seed-data";

function loadEnvLocal() {
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, "utf8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIdx = line.indexOf("=");
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

loadEnvLocal();

const envSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.string().url(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(20, {
    message:
      "SUPABASE_SERVICE_ROLE_KEY is missing or empty. Set it in .env.local before running npm run seed.",
  }),
});

async function main() {
  const parsed = envSchema.safeParse({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
  });

  if (!parsed.success) {
    console.error("Environment validation failed:");
    for (const issue of parsed.error.issues) {
      console.error(`- ${issue.path.join(".")}: ${issue.message}`);
    }
    process.exit(1);
  }

  const supabase = createClient(
    parsed.data.NEXT_PUBLIC_SUPABASE_URL,
    parsed.data.SUPABASE_SERVICE_ROLE_KEY,
    {
      auth: { persistSession: false, autoRefreshToken: false },
    },
  );

  // 1. Ensure private test-assets bucket exists
  const { data: existingBucket, error: bucketGetErr } =
    await supabase.storage.getBucket("test-assets");
  if (bucketGetErr && !existingBucket) {
    const { error: createBucketErr } = await supabase.storage.createBucket(
      "test-assets",
      {
        public: false,
        fileSizeLimit: 10 * 1024 * 1024,
        allowedMimeTypes: [
          "image/png",
          "image/jpeg",
          "audio/wav",
          "audio/mpeg",
          "video/mp4",
        ],
      },
    );
    if (createBucketErr) {
      throw new Error(`Bucket creation failed: ${createBucketErr.message}`);
    }
    console.log("Created private bucket: test-assets");
  } else {
    console.log("Verified bucket exists: test-assets");
  }

  // 2. Upload placeholder assets into test-assets bucket
  for (const asset of TEST_ASSETS_SEED) {
    const absFile = path.resolve(process.cwd(), asset.local_file);
    const bytes = fs.readFileSync(absFile);
    const { error: uploadErr } = await supabase.storage
      .from("test-assets")
      .upload(asset.storage_path, bytes, {
        contentType: asset.mime,
        upsert: true,
      });
    if (uploadErr) {
      throw new Error(
        `Failed uploading ${asset.storage_path}: ${uploadErr.message}`,
      );
    }
    console.log(`Uploaded asset: test-assets/${asset.storage_path}`);
  }

  // 3. Upsert test_assets rows
  const testAssetRows = TEST_ASSETS_SEED.map((a) => ({
    type: a.type,
    storage_path: a.storage_path,
    duration_sec: a.duration_sec,
    mime: a.mime,
    description: a.description,
    expected_text: a.expected_text,
  }));
  const { error: assetDbErr } = await supabase
    .from("test_assets")
    .upsert(testAssetRows, { onConflict: "storage_path" });
  if (assetDbErr) {
    throw new Error(`test_assets upsert failed: ${assetDbErr.message}`);
  }
  console.log(`Upserted ${testAssetRows.length} test_assets rows`);

  // 4. Upsert providers rows and map slug -> id
  const { data: upsertedProviders, error: provErr } = await supabase
    .from("providers")
    .upsert(PROVIDERS_SEED, { onConflict: "slug" })
    .select("id, slug");
  if (provErr || !upsertedProviders) {
    throw new Error(`providers upsert failed: ${provErr?.message}`);
  }
  const slugToId = new Map(upsertedProviders.map((p) => [p.slug, p.id]));
  console.log(`Upserted ${upsertedProviders.length} providers rows`);

  // 5. Upsert capabilities rows
  const capabilityRows = CAPABILITIES_SEED.map((cap) => {
    const providerId = slugToId.get(cap.provider_slug);
    if (!providerId) {
      throw new Error(`Unknown provider_slug: ${cap.provider_slug}`);
    }
    return {
      provider_id: providerId,
      key: cap.key,
      label: cap.label,
      method: cap.method,
      path: cap.path,
      request_template: cap.request_template,
      success_rule: cap.success_rule,
      cost_warning: cap.cost_warning,
      asset_type: cap.asset_type,
      async_job: cap.async_job,
      poll_path: cap.poll_path,
      source_url: cap.source_url,
      confirmation_note: cap.confirmation_note,
      fallback_endpoints: cap.fallback_endpoints ?? null,
      model_selection: cap.model_selection ?? null,
      host: cap.host ?? null,
      max_response_bytes: cap.max_response_bytes ?? (cap.cost_warning ? 8 * 1024 * 1024 : 1024 * 1024),
      max_wait_ms: cap.max_wait_ms ?? null,
      job_id_pattern: cap.job_id_pattern ?? null,
    };
  });
  const { error: capErr } = await supabase
    .from("capabilities")
    .upsert(capabilityRows, { onConflict: "provider_id,key" });
  if (capErr) {
    throw new Error(`capabilities upsert failed: ${capErr.message}`);
  }
  console.log(`Upserted ${capabilityRows.length} capabilities rows`);

  // 6. Upsert sample_prompts rows
  const { error: promptErr } = await supabase
    .from("sample_prompts")
    .upsert(SAMPLE_PROMPTS_SEED, { onConflict: "prompt" });
  if (promptErr) {
    throw new Error(`sample_prompts upsert failed: ${promptErr.message}`);
  }
  console.log(`Upserted ${SAMPLE_PROMPTS_SEED.length} sample_prompts rows`);
}

main().catch((err) => {
  console.error("Seed failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});

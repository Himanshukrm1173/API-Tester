import "server-only";

import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { testAssetSchema } from "./types";

export const TEST_ASSETS_BUCKET = "test-assets";
export const TEST_ASSETS_BUCKET_LIMIT_BYTES = 10 * 1024 * 1024; // 10 MB bucket limit

const serverStorageEnvSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.string().url(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(20),
});

export interface LoadedTestAsset {
  type: "image" | "audio" | "video";
  mime: string;
  durationSec: number | null;
  description: string;
  expectedText: string | null;
  bytes: Uint8Array;
}

export function getServiceRoleRedactionSecrets(): string[] {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  return key ? [key] : [];
}

function createServiceRoleClient() {
  const parsed = serverStorageEnvSchema.safeParse({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
  });

  if (!parsed.success) {
    throw new Error("Server storage credentials are not configured.");
  }

  return createClient(
    parsed.data.NEXT_PUBLIC_SUPABASE_URL,
    parsed.data.SUPABASE_SERVICE_ROLE_KEY,
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    },
  );
}

/**
 * Fetches a test asset strictly on the server using SUPABASE_SERVICE_ROLE_KEY.
 * Enforces the bucket size limit and never exposes storage paths, signed URLs,
 * or the service role key to callers.
 */
export async function loadServerTestAsset(
  assetType: "image" | "audio" | "video",
): Promise<LoadedTestAsset> {
  const supabase = createServiceRoleClient();

  const { data: row, error: metaError } = await supabase
    .from("test_assets")
    .select(
      "id, type, storage_path, duration_sec, mime, description, expected_text, created_at",
    )
    .eq("type", assetType)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (metaError || !row) {
    throw new Error("Requested test asset metadata could not be loaded.");
  }

  const parsedRow = testAssetSchema.parse(row);

  const { data: blob, error: downloadError } = await supabase.storage
    .from(TEST_ASSETS_BUCKET)
    .download(parsedRow.storage_path);

  if (downloadError || !blob) {
    throw new Error("Requested test asset binary could not be loaded.");
  }

  if (blob.size > TEST_ASSETS_BUCKET_LIMIT_BYTES) {
    throw new Error("Test asset exceeds storage bucket size limit.");
  }

  const arrayBuffer = await blob.arrayBuffer();
  if (arrayBuffer.byteLength > TEST_ASSETS_BUCKET_LIMIT_BYTES) {
    throw new Error("Test asset exceeds storage bucket size limit.");
  }

  return {
    type: parsedRow.type,
    mime: parsedRow.mime,
    durationSec: parsedRow.duration_sec,
    description: parsedRow.description,
    expectedText: parsedRow.expected_text,
    bytes: new Uint8Array(arrayBuffer),
  };
}

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  capabilitySchema,
  providerSchema,
  publicSampleAssetSchema,
  samplePromptSchema,
  type Capability,
  type Provider,
  type ProviderWithCapabilityCount,
  type PublicSampleAsset,
  type SamplePrompt,
} from "./types";

const PROVIDER_SELECT =
  "id, slug, name, base_url, allowed_hosts, auth_type, auth_header_name, docs_url, free_offer_type, free_offer_note, offer_status, source_url, last_verified, created_at";

const CAPABILITY_SELECT =
  "id, provider_id, key, label, host, method, path, request_template, success_rule, cost_warning, asset_type, async_job, poll_path, max_response_bytes, max_wait_ms, job_id_pattern, source_url, confirmation_note, fallback_endpoints, model_selection, created_at";

const SAMPLE_PROMPT_SELECT = "id, category, prompt, created_at";

const PUBLIC_TEST_ASSET_SELECT =
  "type, duration_sec, mime, description, expected_text";

function sanitizeSearchTerm(raw: string): string {
  // Remove PostgREST filter syntax characters and SQL wildcard metacharacters
  return raw
    .trim()
    .replace(/[,()*%_'\\"]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
}

export async function listProvidersWithCounts(
  client: SupabaseClient,
  searchTerm = "",
): Promise<ProviderWithCapabilityCount[]> {
  const clean = sanitizeSearchTerm(searchTerm);

  let query = client
    .from("providers")
    .select(`${PROVIDER_SELECT}, capabilities(count)`)
    .order("name", { ascending: true });

  if (clean.length > 0) {
    const pattern = `%${clean}%`;
    query = query.or(
      `name.ilike.${pattern},slug.ilike.${pattern},free_offer_note.ilike.${pattern}`,
    );
  }

  const { data, error } = await query;
  if (error) {
    throw new Error(`Failed to load providers: ${error.message}`);
  }

  return (data ?? []).map((row) => {
    const parsed = providerSchema.parse(row);
    const capRel = (row as { capabilities?: Array<{ count: number }> })
      .capabilities;
    const count =
      Array.isArray(capRel) && capRel.length > 0
        ? Number(capRel[0]?.count ?? 0)
        : 0;
    return {
      ...parsed,
      capability_count: count,
    };
  });
}

export async function getProviderWithCapabilitiesBySlug(
  client: SupabaseClient,
  slug: string,
): Promise<{ provider: Provider; capabilities: Capability[] } | null> {
  const { data: providerRow, error: providerErr } = await client
    .from("providers")
    .select(PROVIDER_SELECT)
    .eq("slug", slug)
    .maybeSingle();

  if (providerErr) {
    throw new Error(`Failed to load provider "${slug}": ${providerErr.message}`);
  }
  if (!providerRow) {
    return null;
  }

  const provider = providerSchema.parse(providerRow);

  const { data: capRows, error: capErr } = await client
    .from("capabilities")
    .select(CAPABILITY_SELECT)
    .eq("provider_id", provider.id)
    .order("cost_warning", { ascending: true })
    .order("label", { ascending: true });

  if (capErr) {
    throw new Error(
      `Failed to load capabilities for "${slug}": ${capErr.message}`,
    );
  }

  const capabilities = (capRows ?? []).map((row) => capabilitySchema.parse(row));
  return { provider, capabilities };
}

export async function listSamplePrompts(
  client: SupabaseClient,
): Promise<SamplePrompt[]> {
  const { data, error } = await client
    .from("sample_prompts")
    .select(SAMPLE_PROMPT_SELECT)
    .order("category", { ascending: true })
    .order("created_at", { ascending: true });

  if (error) {
    throw new Error(`Failed to load sample prompts: ${error.message}`);
  }

  return (data ?? []).map((row) => samplePromptSchema.parse(row));
}

function getSafeDisplayName(
  type: "image" | "audio" | "video",
  mime: string,
  durationSec: number | null,
): string {
  const ext = mime.includes("png")
    ? "png"
    : mime.includes("jpeg")
      ? "jpg"
      : mime.includes("wav")
        ? "wav"
        : mime.includes("mpeg")
          ? "mp3"
          : mime.includes("mp4")
            ? "mp4"
            : "bin";
  if ((type === "audio" || type === "video") && durationSec !== null) {
    return `sample-${type}-${Math.round(durationSec)}s.${ext}`;
  }
  return `sample-${type}.${ext}`;
}

/**
 * Loads safe public metadata for image/audio/video test assets without selecting
 * or exposing private storage_path values or signed URLs to client components.
 */
export async function listPublicSampleAssets(
  client: SupabaseClient,
): Promise<PublicSampleAsset[]> {
  const { data, error } = await client
    .from("test_assets")
    .select(PUBLIC_TEST_ASSET_SELECT)
    .in("type", ["image", "audio", "video"])
    .order("type", { ascending: true });

  if (error) {
    throw new Error(`Failed to load test asset metadata: ${error.message}`);
  }

  return (data ?? []).map((row) => {
    const assetType =
      row.type === "audio"
        ? "audio"
        : row.type === "video"
          ? "video"
          : "image";
    const duration =
      row.duration_sec === null || row.duration_sec === undefined
        ? null
        : Number(row.duration_sec);
    const parsedDuration =
      duration !== null && Number.isFinite(duration) ? duration : null;
    const mime = typeof row.mime === "string" ? row.mime : "application/octet-stream";

    return publicSampleAssetSchema.parse({
      type: assetType,
      displayName: getSafeDisplayName(assetType, mime, parsedDuration),
      mime,
      durationSec: parsedDuration,
      description: String(row.description ?? ""),
      expectedText:
        typeof row.expected_text === "string" ? row.expected_text : null,
    });
  });
}

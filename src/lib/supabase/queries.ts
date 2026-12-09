import type { SupabaseClient } from "@supabase/supabase-js";
import {
  capabilitySchema,
  providerSchema,
  publicSampleAssetSchema,
  samplePromptSchema,
  type Capability,
  type FreeOfferType,
  type OfferStatus,
  type Provider,
  type ProviderWithCapabilityCount,
  type PublicSampleAsset,
  type SamplePrompt,
} from "./types";

const PROVIDER_SELECT =
  "id, slug, name, aliases, category, base_url, allowed_hosts, auth_type, auth_header_name, docs_url, free_offer_type, free_offer_note, offer_status, source_url, last_verified, created_at";

const CAPABILITY_SELECT =
  "id, provider_id, key, label, host, method, path, request_template, success_rule, cost_warning, asset_type, async_job, poll_path, max_response_bytes, max_wait_ms, job_id_pattern, source_url, confirmation_note, fallback_endpoints, model_selection, created_at";

const SAMPLE_PROMPT_SELECT = "id, category, prompt, created_at";

const PUBLIC_TEST_ASSET_SELECT =
  "type, duration_sec, mime, description, expected_text";

export const STALE_VERIFICATION_DAYS = 90;

export interface ProviderFilterOptions {
  searchTerm?: string;
  offerType?: FreeOfferType | "all";
  category?: string | "all";
  offerStatus?: OfferStatus | "all";
}

function sanitizeSearchTerm(raw: string): string {
  return raw
    .trim()
    .replace(/[,()*%_'\\"]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
}

function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;

  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0]!;
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const temp = prev[j]!;
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      prev[j] = Math.min(prev[j]! + 1, prev[j - 1]! + 1, diag + cost);
      diag = temp;
    }
  }
  return prev[b.length]!;
}

export function matchesProviderSearch(
  provider: Pick<Provider, "name" | "slug" | "aliases" | "free_offer_note">,
  rawSearch: string,
): boolean {
  const clean = sanitizeSearchTerm(rawSearch).toLowerCase();
  if (!clean) return true;

  const candidates = [
    provider.name.toLowerCase(),
    provider.slug.toLowerCase(),
    ...provider.aliases.map((alias) => alias.toLowerCase()),
  ];

  if (candidates.some((cand) => cand.includes(clean))) {
    return true;
  }

  if (provider.free_offer_note.toLowerCase().includes(clean)) {
    return true;
  }

  // Lightweight typo tolerance for queries >= 4 chars
  if (clean.length >= 4) {
    const maxDist = clean.length >= 7 ? 2 : 1;
    for (const cand of candidates) {
      const words = cand.split(/[\s-]+/).filter(Boolean);
      if (
        levenshteinDistance(clean, cand) <= maxDist ||
        words.some((w) => w.length >= 4 && levenshteinDistance(clean, w) <= maxDist)
      ) {
        return true;
      }
    }
  }

  return false;
}

export function filterProviders(
  providers: ProviderWithCapabilityCount[],
  filters: ProviderFilterOptions = {},
): ProviderWithCapabilityCount[] {
  const {
    searchTerm = "",
    offerType = "all",
    category = "all",
    offerStatus = "all",
  } = filters;

  return providers.filter((provider) => {
    if (offerType !== "all" && provider.free_offer_type !== offerType) {
      return false;
    }
    if (
      category !== "all" &&
      !provider.category.some((c) => c.toLowerCase() === category.toLowerCase())
    ) {
      return false;
    }
    if (offerStatus !== "all" && provider.offer_status !== offerStatus) {
      return false;
    }
    if (searchTerm.trim() && !matchesProviderSearch(provider, searchTerm)) {
      return false;
    }
    return true;
  });
}

export function isProviderStale(
  lastVerified: string,
  nowMs = Date.now(),
): boolean {
  const verifiedMs = Date.parse(lastVerified);
  if (Number.isNaN(verifiedMs)) return true;
  const ageDays = (nowMs - verifiedMs) / (1000 * 60 * 60 * 24);
  return ageDays > STALE_VERIFICATION_DAYS;
}

export async function listProvidersWithCounts(
  client: SupabaseClient,
  searchTermOrFilters: string | ProviderFilterOptions = "",
): Promise<ProviderWithCapabilityCount[]> {
  const filters: ProviderFilterOptions =
    typeof searchTermOrFilters === "string"
      ? { searchTerm: searchTermOrFilters }
      : searchTermOrFilters;

  const { data, error } = await client
    .from("providers")
    .select(`${PROVIDER_SELECT}, capabilities(count)`)
    .order("name", { ascending: true });

  if (error) {
    throw new Error(`Failed to load providers: ${error.message}`);
  }

  const all = (data ?? []).map((row) => {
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

  return filterProviders(all, filters);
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
    const mime =
      typeof row.mime === "string" ? row.mime : "application/octet-stream";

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

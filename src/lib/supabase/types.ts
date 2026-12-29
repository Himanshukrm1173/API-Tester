import { z } from "zod";

export const freeOfferTypeSchema = z.enum([
  "api_access",
  "consumer_subscription",
  "none",
]);

export const offerStatusSchema = z.enum([
  "active",
  "conditional",
  "paid_only",
  "expired",
  "closed",
  "unknown",
]);

export const httpMethodSchema = z.enum(["GET", "POST", "PUT", "PATCH", "DELETE"]);

export const fallbackEndpointSchema = z.object({
  method: httpMethodSchema,
  path: z.string().min(1),
  request_template: z.record(z.string(), z.unknown()).nullable(),
  success_rule: z.record(z.string(), z.unknown()).nullable(),
  source_url: z.string().nullable().optional(),
});

export const modelSelectionSchema = z.object({
  items_path: z.string().optional(),
  id_field: z.string().optional(),
  strip_prefix: z.string().optional(),
  default_model: z.string().optional(),
  preferred_models: z.array(z.string()).optional(),
  include_prefixes: z.array(z.string()).optional(),
  exclude_substrings: z.array(z.string()).optional(),
  exclude_access: z.array(z.string()).optional(),
  require_method: z.string().optional(),
});

export const providerSchema = z.object({
  id: z.string().uuid(),
  slug: z.string(),
  name: z.string(),
  aliases: z.array(z.string()).default([]),
  category: z.array(z.string()).default([]),
  base_url: z.string().url(),
  allowed_hosts: z.array(z.string()).default([]),
  auth_type: z.enum(["bearer", "api_key_header", "query_param", "none"]),
  auth_header_name: z.string().nullable(),
  docs_url: z.string().url(),
  free_offer_type: freeOfferTypeSchema,
  free_offer_note: z.string(),
  offer_status: offerStatusSchema,
  source_url: z.string().url(),
  last_verified: z.string(),
  created_at: z.string(),
});

export const capabilitySchema = z.object({
  id: z.string().uuid(),
  provider_id: z.string().uuid(),
  key: z.string(),
  label: z.string(),
  host: z.string().nullable().optional(),
  method: httpMethodSchema.nullable(),
  path: z.string().nullable(),
  request_template: z.record(z.string(), z.unknown()).nullable(),
  success_rule: z.record(z.string(), z.unknown()).nullable(),
  cost_warning: z.boolean(),
  asset_type: z.enum(["image", "audio", "video", "document"]).nullable(),
  async_job: z.boolean(),
  poll_path: z.string().nullable(),
  max_response_bytes: z.number().int().positive().optional(),
  max_wait_ms: z.number().int().positive().nullable().optional(),
  job_id_pattern: z.string().nullable().optional(),
  source_url: z.string().nullable(),
  confirmation_note: z.string().nullable(),
  fallback_endpoints: z.array(fallbackEndpointSchema).nullable().optional(),
  model_selection: modelSelectionSchema.nullable().optional(),
  created_at: z.string(),
});

export const samplePromptSchema = z.object({
  id: z.string().uuid(),
  category: z.enum([
    "factual",
    "reasoning",
    "decision-making",
    "coding",
    "summarization",
  ]),
  prompt: z.string(),
  created_at: z.string(),
});

export const testAssetSchema = z.object({
  id: z.string().uuid(),
  type: z.enum(["image", "audio", "video"]),
  storage_path: z.string().min(1),
  duration_sec: z.union([z.number(), z.string()]).nullable().transform((val) => {
    if (val === null || val === undefined) return null;
    const parsed = typeof val === "number" ? val : Number.parseFloat(val);
    return Number.isFinite(parsed) ? parsed : null;
  }),
  mime: z.string().min(1),
  description: z.string(),
  expected_text: z.string().nullable(),
  created_at: z.string(),
});

export const publicSampleAssetSchema = z.object({
  type: z.enum(["image", "audio", "video"]),
  displayName: z.string(),
  mime: z.string(),
  durationSec: z.number().nullable(),
  description: z.string(),
  expectedText: z.string().nullable(),
});

export type FreeOfferType = z.infer<typeof freeOfferTypeSchema>;
export type OfferStatus = z.infer<typeof offerStatusSchema>;
export type FallbackEndpoint = z.infer<typeof fallbackEndpointSchema>;
export type ModelSelectionConfig = z.infer<typeof modelSelectionSchema>;
export type Provider = z.infer<typeof providerSchema>;
export type Capability = z.infer<typeof capabilitySchema>;
export type SamplePrompt = z.infer<typeof samplePromptSchema>;
export type TestAsset = z.infer<typeof testAssetSchema>;
export type PublicSampleAsset = z.infer<typeof publicSampleAssetSchema>;

export interface ProviderWithCapabilityCount extends Provider {
  capability_count: number;
  selectable_count?: number;
}

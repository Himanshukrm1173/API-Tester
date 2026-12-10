import { z } from "zod";
import { redactSecret, redactUnknown } from "@/lib/security/redaction";
import {
  buildSafeProviderUrl,
  validateAllowlistedMediaUrl,
} from "@/lib/security/url-guard";
import type {
  Capability,
  FallbackEndpoint,
  ModelSelectionConfig,
  Provider,
} from "@/lib/supabase/types";
import {
  createBoundedPreviewDataUrl,
  decodeBase64Bytes,
  type MediaKind,
  validateGeneratedMediaBytes,
} from "./media";
import { mapHttpStatusToResult, type TestStatus } from "./status";
import {
  compareTranscript,
  STT_TRANSCRIPT_MATCH_THRESHOLD,
} from "./transcript";

export const REQUEST_TIMEOUT_MS = 20_000;
export const POLL_REQUEST_TIMEOUT_MS = 15_000;
export const MAX_RESPONSE_BYTES = 1024 * 1024; // 1 MB default
export const MAX_MEDIA_RESPONSE_BYTES = 8 * 1024 * 1024; // 8 MB for generated media
export const MAX_OUTBOUND_REQUEST_BYTES = 1024 * 1024; // 1 MB outbound cap
export const MAX_PREVIEW_CHARS = 300;
export const MAX_TRANSCRIPT_CHARS = 2000;
export const DEFAULT_JOB_ID_REGEX = /^[A-Za-z0-9_-]{4,128}$/;

export const DEFAULT_TEST_PROMPT =
  "Reply in one short sentence confirming you received this test prompt.";
export const DEFAULT_VISION_PROMPT = "Describe this image in one sentence.";

export const PHASE4_ENABLED_CAPABILITY_KEYS = [
  "list_models",
  "text",
  "reasoning",
  "vision",
  "stt",
  "embeddings",
  "translation",
  "image_generation",
  "tts",
  "video_generation",
  "video_understanding",
] as const;

export const PHASE3_ENABLED_CAPABILITY_KEYS = PHASE4_ENABLED_CAPABILITY_KEYS;
export const PHASE2_TEXT_CAPABILITY_KEYS = PHASE4_ENABLED_CAPABILITY_KEYS;

export type Phase4CapabilityKey =
  (typeof PHASE4_ENABLED_CAPABILITY_KEYS)[number];

export const testRequestSchema = z
  .object({
    providerSlug: z.string().trim().min(1).max(100),
    capabilityKey: z.enum(PHASE4_ENABLED_CAPABILITY_KEYS),
    apiKey: z.string().trim().min(1, "API key is required.").max(512),
    prompt: z.string().max(2000).optional(),
    model: z.string().trim().max(200).optional(),
    captchaToken: z.string().max(4096).optional(),
  })
  .strict();

export const pollRequestSchema = z
  .object({
    providerSlug: z.string().trim().min(1).max(100),
    capabilityKey: z.enum(PHASE4_ENABLED_CAPABILITY_KEYS),
    apiKey: z.string().trim().min(1, "API key is required.").max(512),
    jobId: z.string().trim().min(1).max(200),
  })
  .strict();

export type TestRequestInput = z.infer<typeof testRequestSchema>;
export type PollRequestInput = z.infer<typeof pollRequestSchema>;

export interface EngineAssetInput {
  type: "image" | "audio" | "video";
  mime: string;
  durationSec: number | null;
  description: string;
  expectedText: string | null;
  bytes: Uint8Array;
}

export interface MediaPreview {
  kind: MediaKind;
  mime: string;
  byteLength: number;
  dataUrl: string | null;
}

export interface TestResult {
  capability: string;
  status: TestStatus;
  httpStatus: number | null;
  latencyMs: number;
  modelUsed: string | null;
  endpointUsed: string | null;
  preview: string;
  reason: string;
  rawResponseRedacted: unknown;
  expectedText?: string | null;
  receivedTranscript?: string | null;
  transcriptOverlap?: number | null;
  transcriptThreshold?: number | null;
  mediaPreview?: MediaPreview | null;
  jobId?: string | null;
  maxWaitMs?: number | null;
  captchaMode?: "enforced" | "dev-bypass" | null;
}

export interface ExecuteCapabilityTestOptions {
  provider: Provider;
  capability: Capability;
  listModelsCapability?: Capability | null;
  asset?: EngineAssetInput | null;
  apiKey: string;
  extraSecrets?: string[];
  prompt?: string;
  model?: string;
  fetchFn?: typeof fetch;
  allowTestLocalhostHttp?: boolean;
  allowedOrigins?: string[];
  allowedHosts?: string[];
}

export interface ExecuteJobPollOptions {
  provider: Provider;
  capability: Capability;
  apiKey: string;
  jobId: string;
  extraSecrets?: string[];
  fetchFn?: typeof fetch;
  allowTestLocalhostHttp?: boolean;
  allowedOrigins?: string[];
  allowedHosts?: string[];
}

export function isPhase4CapabilityEnabled(capability: Capability): boolean {
  return (PHASE4_ENABLED_CAPABILITY_KEYS as readonly string[]).includes(
    capability.key,
  );
}

export function isPhase3CapabilityEnabled(capability: Capability): boolean {
  return isPhase4CapabilityEnabled(capability);
}

export function isPhase2TextCapability(capability: Capability): boolean {
  return isPhase4CapabilityEnabled(capability);
}

export function hasConfirmedEndpoint(capability: Capability): boolean {
  return Boolean(capability.method && capability.path);
}

export function validateJobId(
  rawJobId: string,
  patternStr?: string | null,
): string {
  const trimmed = rawJobId.trim();
  if (
    !trimmed ||
    trimmed.includes("://") ||
    trimmed.includes("/") ||
    trimmed.includes("\\") ||
    trimmed.includes("..") ||
    /\s/.test(trimmed)
  ) {
    throw new Error("Invalid job identifier.");
  }

  let regex = DEFAULT_JOB_ID_REGEX;
  if (patternStr) {
    try {
      regex = new RegExp(patternStr);
    } catch {
      regex = DEFAULT_JOB_ID_REGEX;
    }
  }

  if (!regex.test(trimmed)) {
    throw new Error("Job identifier failed provider format validation.");
  }

  return trimmed;
}

function sanitizePrompt(
  prompt: string | undefined,
  capabilityKey: string,
): string {
  const trimmed = prompt?.trim();
  if (trimmed && trimmed.length > 0) return trimmed;
  if (capabilityKey === "vision") return DEFAULT_VISION_PROMPT;
  return DEFAULT_TEST_PROMPT;
}

function validateModelIdentifier(model: string): string {
  const trimmed = model.trim();
  if (!trimmed) {
    throw new Error("Model identifier cannot be empty.");
  }
  if (/[\s?#\\]/.test(trimmed) || trimmed.includes("..")) {
    throw new Error("Model identifier contains disallowed characters.");
  }
  return trimmed;
}

export function buildAuthHeaders(
  provider: Provider,
  apiKey: string,
): Record<string, string> {
  const headers: Record<string, string> = {};
  const trimmedKey = apiKey.trim();

  if (provider.auth_type === "bearer") {
    const headerName = provider.auth_header_name || "Authorization";
    headers[headerName] = `Bearer ${trimmedKey}`;
  } else if (provider.auth_type === "api_key_header") {
    const headerName = provider.auth_header_name || "x-api-key";
    headers[headerName] = trimmedKey;
  }

  return headers;
}

export interface TemplateRenderVars {
  prompt: string;
  model: string | null;
  assetBase64?: string | null;
  assetMime?: string | null;
  assetDataUrl?: string | null;
}

export function renderTemplateValue(
  value: unknown,
  vars: TemplateRenderVars,
): unknown {
  if (typeof value === "string") {
    let rendered = value.replaceAll("{{prompt}}", vars.prompt);
    if (vars.model !== null) {
      rendered = rendered.replaceAll("{{model}}", vars.model);
    }
    if (vars.assetBase64) {
      rendered = rendered.replaceAll("{{asset_base64}}", vars.assetBase64);
    }
    if (vars.assetMime) {
      rendered = rendered.replaceAll("{{asset_mime}}", vars.assetMime);
    }
    if (vars.assetDataUrl) {
      rendered = rendered.replaceAll("{{asset_data_url}}", vars.assetDataUrl);
    }
    return rendered;
  }

  if (Array.isArray(value)) {
    return value.map((item) => renderTemplateValue(item, vars));
  }

  if (value !== null && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(
      value as Record<string, unknown>,
    )) {
      out[key] = renderTemplateValue(entry, vars);
    }
    return out;
  }

  return value;
}

export function renderEndpointPath(
  pathTemplate: string,
  model: string | null,
): string {
  if (!pathTemplate.includes("{{model}}")) {
    return pathTemplate;
  }
  if (!model) {
    throw new Error("A model ID is required to construct this endpoint path.");
  }
  const cleanModel = validateModelIdentifier(model);
  return pathTemplate.replaceAll("{{model}}", cleanModel);
}

export function readJsonPath(root: unknown, path: string): unknown {
  if (root === null || root === undefined || !path) return undefined;

  const segments = path
    .replace(/\[(\d+)\]/g, ".$1")
    .split(".")
    .filter((segment) => segment.length > 0);

  let current: unknown = root;
  for (const segment of segments) {
    if (current === null || current === undefined) {
      return undefined;
    }

    if (Array.isArray(current)) {
      const idx = Number.parseInt(segment, 10);
      if (Number.isNaN(idx) || idx < 0 || idx >= current.length) {
        return undefined;
      }
      current = current[idx];
      continue;
    }

    if (typeof current === "object") {
      current = (current as Record<string, unknown>)[segment];
      continue;
    }

    return undefined;
  }

  return current;
}

function isNonEmptyValue(val: unknown): boolean {
  if (val === undefined || val === null) return false;
  if (typeof val === "string") return val.length > 0;
  return true;
}

export function evaluateSuccessRule(
  rule: Record<string, unknown> | null,
  httpStatus: number,
  parsedJson: unknown,
  rawBytesLength: number,
): boolean {
  if (!rule) {
    return httpStatus >= 200 && httpStatus < 300;
  }

  if (Array.isArray(rule.status)) {
    const allowedStatuses = rule.status.filter(
      (code): code is number => typeof code === "number",
    );
    if (allowedStatuses.length > 0 && !allowedStatuses.includes(httpStatus)) {
      return false;
    }
  } else if (httpStatus < 200 || httpStatus >= 300) {
    return false;
  }

  if (typeof rule.binaryMinBytes === "number") {
    return rawBytesLength >= rule.binaryMinBytes;
  }

  if (typeof rule.jsonHasNonEmptyArray === "string") {
    const arr = readJsonPath(parsedJson, rule.jsonHasNonEmptyArray);
    if (!Array.isArray(arr) || arr.length === 0) {
      return false;
    }
  }

  if (typeof rule.jsonPathExists === "string") {
    const val = readJsonPath(parsedJson, rule.jsonPathExists);
    if (!isNonEmptyValue(val)) {
      return false;
    }
  }

  if (Array.isArray(rule.jsonPathExistsAny)) {
    const anyPaths = rule.jsonPathExistsAny.filter(
      (p): p is string => typeof p === "string",
    );
    if (
      anyPaths.length > 0 &&
      !anyPaths.some((p) => isNonEmptyValue(readJsonPath(parsedJson, p)))
    ) {
      return false;
    }
  }

  if (
    rule.jsonPathEquals !== null &&
    typeof rule.jsonPathEquals === "object"
  ) {
    const eqRule = rule.jsonPathEquals as { path?: unknown; value?: unknown };
    if (typeof eqRule.path === "string") {
      const actual = readJsonPath(parsedJson, eqRule.path);
      if (actual !== eqRule.value) {
        return false;
      }
    }
  }

  if (
    !parsedJson &&
    (typeof rule.jsonHasNonEmptyArray === "string" ||
      typeof rule.jsonPathExists === "string" ||
      Array.isArray(rule.jsonPathExistsAny) ||
      rule.jsonPathEquals)
  ) {
    return false;
  }

  return rawBytesLength > 0 || parsedJson !== null;
}

export function selectModelFromList(
  listJson: unknown,
  listConfig: ModelSelectionConfig | null | undefined,
  targetConfig: ModelSelectionConfig | null | undefined,
): string | null {
  const itemsPath = listConfig?.items_path ?? "data";
  const idField = listConfig?.id_field ?? "id";
  const stripPrefix = listConfig?.strip_prefix;

  const rawItems = readJsonPath(listJson, itemsPath);
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    return targetConfig?.default_model ?? null;
  }

  const candidateIds: string[] = [];

  for (const item of rawItems) {
    let rawId: unknown = item;
    if (item !== null && typeof item === "object") {
      const record = item as Record<string, unknown>;
      rawId = record[idField];

      if (targetConfig?.require_method) {
        const methods = record.supportedGenerationMethods;
        if (
          !Array.isArray(methods) ||
          !methods.includes(targetConfig.require_method)
        ) {
          continue;
        }
      }

      if (
        targetConfig?.exclude_access &&
        typeof record.access === "string" &&
        targetConfig.exclude_access.includes(record.access.toLowerCase())
      ) {
        continue;
      }
    }

    if (typeof rawId !== "string" || rawId.trim().length === 0) {
      continue;
    }

    let modelId = rawId.trim();
    if (stripPrefix && modelId.startsWith(stripPrefix)) {
      modelId = modelId.slice(stripPrefix.length);
    }

    const lowerId = modelId.toLowerCase();

    if (
      targetConfig?.include_prefixes &&
      targetConfig.include_prefixes.length > 0 &&
      !targetConfig.include_prefixes.some((prefix) =>
        lowerId.startsWith(prefix.toLowerCase()),
      )
    ) {
      continue;
    }

    if (
      targetConfig?.exclude_substrings &&
      targetConfig.exclude_substrings.some((substr) =>
        lowerId.includes(substr.toLowerCase()),
      )
    ) {
      continue;
    }

    candidateIds.push(modelId);
  }

  if (candidateIds.length === 0) {
    return targetConfig?.default_model ?? null;
  }

  if (targetConfig?.preferred_models) {
    for (const preferred of targetConfig.preferred_models) {
      if (candidateIds.includes(preferred)) {
        return preferred;
      }
    }
  }

  return candidateIds[0] ?? targetConfig?.default_model ?? null;
}

export function truncatePreview(text: string): string {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (normalized.length <= MAX_PREVIEW_CHARS) {
    return normalized;
  }
  return `${normalized.slice(0, MAX_PREVIEW_CHARS - 3).trimEnd()}...`;
}

function extractTextFromNestedContent(blocks: unknown): string | null {
  if (!Array.isArray(blocks)) return null;
  const parts: string[] = [];
  for (const block of blocks) {
    if (typeof block === "string") {
      parts.push(block);
      continue;
    }
    if (block && typeof block === "object") {
      const obj = block as Record<string, unknown>;
      if (typeof obj.text === "string" && obj.text.length > 0) {
        parts.push(obj.text);
      } else if (Array.isArray(obj.content)) {
        const inner = extractTextFromNestedContent(obj.content);
        if (inner) parts.push(inner);
      }
    }
  }
  return parts.length > 0 ? parts.join(" ") : null;
}

export function extractProviderErrorDetail(
  parsedJson: unknown,
  rawText: string,
  apiKey: string,
  extraSecrets: string[] = [],
): string | null {
  const candidates = [
    readJsonPath(parsedJson, "error.message"),
    readJsonPath(parsedJson, "[0].error.message"),
    readJsonPath(parsedJson, "message"),
    readJsonPath(parsedJson, "[0].message"),
    readJsonPath(parsedJson, "detail"),
    readJsonPath(parsedJson, "error"),
  ];

  for (const cand of candidates) {
    if (typeof cand === "string" && cand.trim().length > 0) {
      return truncatePreview(redactSecret(cand, apiKey, extraSecrets));
    }
  }

  if (rawText.trim().length > 0) {
    return truncatePreview(redactSecret(rawText, apiKey, extraSecrets));
  }

  return null;
}

export function extractFullCapabilityOutputText(
  parsedJson: unknown,
  rawText: string,
  apiKey: string,
  extraSecrets: string[] = [],
): string {
  const textCandidates = [
    readJsonPath(parsedJson, "output_text"),
    readJsonPath(parsedJson, "transcript"),
    readJsonPath(parsedJson, "translated_text"),
    readJsonPath(parsedJson, "text"),
    extractTextFromNestedContent(readJsonPath(parsedJson, "output")),
    extractTextFromNestedContent(readJsonPath(parsedJson, "outputs")),
    extractTextFromNestedContent(readJsonPath(parsedJson, "steps")),
    readJsonPath(parsedJson, "candidates[0].content.parts[0].text"),
    readJsonPath(parsedJson, "choices[0].message.content"),
    readJsonPath(parsedJson, "choices[0].message.reasoning_content"),
    readJsonPath(parsedJson, "error.message"),
    readJsonPath(parsedJson, "[0].error.message"),
    readJsonPath(parsedJson, "message"),
    readJsonPath(parsedJson, "[0].message"),
  ];

  for (const cand of textCandidates) {
    if (typeof cand === "string" && cand.trim().length > 0) {
      return redactSecret(cand, apiKey, extraSecrets).trim();
    }
  }

  if (parsedJson === null && rawText.trim().length > 0) {
    return redactSecret(rawText, apiKey, extraSecrets).trim();
  }

  return "";
}

export function extractPreview(
  capabilityKey: string,
  parsedJson: unknown,
  rawText: string,
  apiKey: string,
  extraSecrets: string[] = [],
): string {
  if (capabilityKey === "list_models" && parsedJson) {
    const models =
      readJsonPath(parsedJson, "models") ?? readJsonPath(parsedJson, "data");
    if (Array.isArray(models) && models.length > 0) {
      const names = models
        .slice(0, 5)
        .map((item) => {
          if (item && typeof item === "object") {
            const rec = item as Record<string, unknown>;
            const raw = rec.id ?? rec.name;
            return typeof raw === "string" ? raw.replace(/^models\//, "") : "";
          }
          return typeof item === "string" ? item : "";
        })
        .filter((name) => name.length > 0);

      const summary = `${models.length} models returned${names.length > 0 ? `: ${names.join(", ")}` : ""}`;
      return truncatePreview(redactSecret(summary, apiKey, extraSecrets));
    }
  }

  const fullText = extractFullCapabilityOutputText(
    parsedJson,
    rawText,
    apiKey,
    extraSecrets,
  );
  if (fullText.length > 0) {
    return truncatePreview(fullText);
  }

  if (rawText.trim().length > 0) {
    return truncatePreview(redactSecret(rawText, apiKey, extraSecrets));
  }

  return "";
}

export async function readResponseWithCap(
  response: Response,
  maxBytes = MAX_RESPONSE_BYTES,
): Promise<{
  rawBytes: Uint8Array;
  rawText: string;
  truncated: boolean;
  contentType: string;
}> {
  const contentType = (response.headers.get("content-type") ?? "").toLowerCase();
  if (!response.body) {
    return {
      rawBytes: new Uint8Array(0),
      rawText: "",
      truncated: false,
      contentType,
    };
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  let truncated = false;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;

      if (totalBytes + value.byteLength > maxBytes) {
        const remaining = maxBytes - totalBytes;
        if (remaining > 0) {
          chunks.push(value.subarray(0, remaining));
          totalBytes += remaining;
        }
        truncated = true;
        await reader.cancel().catch(() => undefined);
        break;
      }

      chunks.push(value);
      totalBytes += value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }

  const combined = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }

  const isBinaryMedia =
    contentType.startsWith("image/") ||
    contentType.startsWith("audio/") ||
    contentType.startsWith("video/") ||
    contentType.startsWith("application/octet-stream");

  const rawText = isBinaryMedia
    ? ""
    : new TextDecoder("utf-8", { fatal: false }).decode(combined);

  return { rawBytes: combined, rawText, truncated, contentType };
}

function tryParseJson(rawText: string): unknown {
  if (!rawText.trim()) return null;
  try {
    return JSON.parse(rawText) as unknown;
  } catch {
    return null;
  }
}

function isTimeoutError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  if (err.name === "TimeoutError" || err.name === "AbortError") return true;
  return err.message.toLowerCase().includes("timed out");
}

function scrubLargeBase64ForRawJson(value: unknown): unknown {
  if (typeof value === "string") {
    if (value.length > 2048 && /^[A-Za-z0-9+/=_\s-]+$/.test(value)) {
      return `[MEDIA_BASE64_OMITTED:${value.length}_CHARS]`;
    }
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => scrubLargeBase64ForRawJson(item));
  }
  if (value !== null && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = scrubLargeBase64ForRawJson(v);
    }
    return out;
  }
  return value;
}

function buildUploadFilename(asset: EngineAssetInput): string {
  if (asset.mime.includes("wav")) return "sample-audio.wav";
  if (asset.mime.includes("mpeg") || asset.mime.includes("mp3")) {
    return "sample-audio.mp3";
  }
  if (asset.mime.includes("png")) return "sample-image.png";
  if (asset.mime.includes("jpeg") || asset.mime.includes("jpg")) {
    return "sample-image.jpg";
  }
  if (asset.mime.includes("mp4")) return "sample-video.mp4";
  return `sample-${asset.type}.bin`;
}

function buildAssetRenderVars(
  asset: EngineAssetInput | null | undefined,
  prompt: string,
  model: string | null,
): TemplateRenderVars {
  if (!asset) {
    return { prompt, model };
  }
  const assetBase64 = Buffer.from(asset.bytes).toString("base64");
  return {
    prompt,
    model,
    assetBase64,
    assetMime: asset.mime,
    assetDataUrl: `data:${asset.mime};base64,${assetBase64}`,
  };
}

interface EndpointAttemptResult {
  httpStatus: number | null;
  timedOut: boolean;
  redirected: boolean;
  rawBytes: Uint8Array;
  rawText: string;
  contentType: string;
  parsedJson: unknown;
  truncated: boolean;
  renderedPath: string;
  transportError: string | null;
}

async function executeEndpointAttempt(params: {
  provider: Provider;
  targetHost?: string | null;
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  pathTemplate: string;
  requestTemplate: Record<string, unknown> | null;
  asset?: EngineAssetInput | null;
  apiKey: string;
  extraSecrets: string[];
  prompt: string;
  model: string | null;
  maxResponseBytes: number;
  timeoutMs: number;
  fetchFn: typeof fetch;
  allowedOrigins: string[];
  allowedHosts: string[];
  allowTestLocalhostHttp: boolean;
}): Promise<EndpointAttemptResult> {
  const renderedPath = renderEndpointPath(params.pathTemplate, params.model);
  const url = buildSafeProviderUrl(
    params.provider.base_url,
    renderedPath,
    params.allowedOrigins,
    {
      allowTestLocalhostHttp: params.allowTestLocalhostHttp,
      targetHostOverride: params.targetHost,
      allowedHosts: params.allowedHosts,
    },
  );

  const headers: Record<string, string> = {
    Accept: "application/json, audio/*, image/*, video/*",
    ...buildAuthHeaders(params.provider, params.apiKey),
  };

  let body: BodyInit | undefined;
  if (
    params.method !== "GET" &&
    params.requestTemplate !== null &&
    params.requestTemplate !== undefined
  ) {
    const vars = buildAssetRenderVars(
      params.asset,
      params.prompt,
      params.model,
    );
    const renderedTemplate = {
      ...(renderTemplateValue(params.requestTemplate, vars) as Record<
        string,
        unknown
      >),
    };

    const customHeaders = renderedTemplate._headers;
    if (
      customHeaders &&
      typeof customHeaders === "object" &&
      !Array.isArray(customHeaders)
    ) {
      for (const [headerName, headerValue] of Object.entries(
        customHeaders as Record<string, unknown>,
      )) {
        const lower = headerName.toLowerCase();
        if (
          typeof headerValue === "string" &&
          lower !== "host" &&
          lower !== "authorization" &&
          lower !== "content-length" &&
          lower !== "transfer-encoding"
        ) {
          headers[headerName] = headerValue;
        }
      }
      delete renderedTemplate._headers;
    }

    if (renderedTemplate.contentType === "multipart/form-data") {
      if (!params.asset) {
        throw new Error(
          "Multipart capability requires a server-side test asset.",
        );
      }
      const estimatedBytes = params.asset.bytes.byteLength + 16 * 1024;
      if (estimatedBytes > MAX_OUTBOUND_REQUEST_BYTES) {
        throw new Error("Outbound multipart payload exceeds size limit.");
      }

      const formData = new FormData();
      const fields = renderedTemplate.fields;
      if (fields && typeof fields === "object" && !Array.isArray(fields)) {
        for (const [fieldKey, fieldValue] of Object.entries(
          fields as Record<string, unknown>,
        )) {
          if (fieldValue !== undefined && fieldValue !== null) {
            formData.set(fieldKey, String(fieldValue));
          }
        }
      }

      const fileField =
        typeof renderedTemplate.fileField === "string" &&
        renderedTemplate.fileField.trim().length > 0
          ? renderedTemplate.fileField.trim()
          : "file";
      const fileBytesCopy = new Uint8Array(params.asset.bytes);
      const blob = new Blob([fileBytesCopy], { type: params.asset.mime });
      formData.set(fileField, blob, buildUploadFilename(params.asset));
      body = formData;
    } else {
      const jsonBody = JSON.stringify(renderedTemplate);
      if (Buffer.byteLength(jsonBody, "utf8") > MAX_OUTBOUND_REQUEST_BYTES) {
        throw new Error("Outbound JSON payload exceeds size limit.");
      }
      headers["Content-Type"] = "application/json";
      body = jsonBody;
    }
  }

  try {
    const response = await params.fetchFn(url.toString(), {
      method: params.method,
      headers,
      body,
      redirect: "manual",
      signal: AbortSignal.timeout(params.timeoutMs),
    });

    if (response.status >= 300 && response.status < 400) {
      return {
        httpStatus: response.status,
        timedOut: false,
        redirected: true,
        rawBytes: new Uint8Array(0),
        rawText: "",
        contentType: "",
        parsedJson: null,
        truncated: false,
        renderedPath,
        transportError: `Upstream returned redirect HTTP ${response.status}; automatic redirects are disabled.`,
      };
    }

    const { rawBytes, rawText, truncated, contentType } =
      await readResponseWithCap(response, params.maxResponseBytes);
    const parsedJson = tryParseJson(rawText);

    return {
      httpStatus: response.status,
      timedOut: false,
      redirected: false,
      rawBytes,
      rawText,
      contentType,
      parsedJson,
      truncated,
      renderedPath,
      transportError: null,
    };
  } catch (err) {
    return {
      httpStatus: null,
      timedOut: isTimeoutError(err),
      redirected: false,
      rawBytes: new Uint8Array(0),
      rawText: "",
      contentType: "",
      parsedJson: null,
      truncated: false,
      renderedPath,
      transportError: redactSecret(
        err instanceof Error
          ? err.message
          : "Network error during provider call.",
        params.apiKey,
        params.extraSecrets,
      ),
    };
  }
}

function extractBase64MediaCandidates(
  parsedJson: unknown,
  kind: MediaKind,
): string[] {
  const candidates: string[] = [];

  if (kind === "image") {
    const openAiB64 = readJsonPath(parsedJson, "data[0].b64_json");
    if (typeof openAiB64 === "string") candidates.push(openAiB64);

    const nvidiaB64 = readJsonPath(parsedJson, "artifacts[0].base64");
    if (typeof nvidiaB64 === "string") candidates.push(nvidiaB64);
  }

  if (kind === "audio") {
    const sarvamAudio = readJsonPath(parsedJson, "audios[0]");
    if (typeof sarvamAudio === "string") candidates.push(sarvamAudio);
  }

  if (kind === "video") {
    const directVideo = readJsonPath(parsedJson, "video.data");
    if (typeof directVideo === "string") candidates.push(directVideo);
  }

  // Gemini Interactions outputs[] or generateContent inlineData
  const outputs = readJsonPath(parsedJson, "outputs");
  if (Array.isArray(outputs)) {
    for (const item of outputs) {
      if (item && typeof item === "object") {
        const rec = item as Record<string, unknown>;
        if (typeof rec.data === "string") candidates.push(rec.data);
      }
    }
  }

  const geminiInline = readJsonPath(
    parsedJson,
    "candidates[0].content.parts[0].inlineData.data",
  );
  if (typeof geminiInline === "string") candidates.push(geminiInline);

  return candidates;
}

function extractMediaUrlCandidate(
  parsedJson: unknown,
  kind: MediaKind,
): string | null {
  const paths =
    kind === "image"
      ? ["data[0].url", "outputs[0].uri", "url"]
      : ["video.url", "outputs[0].uri", "outputs[0].url", "url"];
  for (const p of paths) {
    const val = readJsonPath(parsedJson, p);
    if (typeof val === "string" && /^https?:\/\//i.test(val)) {
      return val;
    }
  }
  return null;
}

async function resolveAndValidateMedia(params: {
  expectedKind: MediaKind;
  attempt: EndpointAttemptResult;
  allowedHosts: string[];
  maxBytes: number;
  apiKey: string;
  provider: Provider;
  fetchFn: typeof fetch;
  allowTestLocalhostHttp: boolean;
}): Promise<{
  valid: boolean;
  mediaPreview: MediaPreview | null;
  reason?: string;
}> {
  if (params.attempt.truncated) {
    return {
      valid: false,
      mediaPreview: null,
      reason: `Media response exceeded ${Math.round(params.maxBytes / (1024 * 1024))} MB safety cap and was truncated.`,
    };
  }

  // 1. Direct binary HTTP response (e.g. OpenAI /v1/audio/speech)
  if (!params.attempt.parsedJson && params.attempt.rawBytes.byteLength > 0) {
    const check = validateGeneratedMediaBytes(
      params.attempt.rawBytes,
      params.expectedKind,
    );
    if (!check.valid || !check.mime) {
      return {
        valid: false,
        mediaPreview: null,
        reason: check.reason,
      };
    }
    return {
      valid: true,
      mediaPreview: {
        kind: params.expectedKind,
        mime: check.mime,
        byteLength: check.byteLength,
        dataUrl: createBoundedPreviewDataUrl(
          check.mime,
          params.attempt.rawBytes,
        ),
      },
    };
  }

  // 2. JSON base64 payload (OpenAI b64_json, NVIDIA artifacts[0].base64, Sarvam audios[0], Gemini outputs)
  const b64Candidates = extractBase64MediaCandidates(
    params.attempt.parsedJson,
    params.expectedKind,
  );
  for (const b64 of b64Candidates) {
    const decoded = decodeBase64Bytes(b64);
    if (!decoded) continue;
    const check = validateGeneratedMediaBytes(decoded, params.expectedKind);
    if (check.valid && check.mime) {
      return {
        valid: true,
        mediaPreview: {
          kind: params.expectedKind,
          mime: check.mime,
          byteLength: check.byteLength,
          dataUrl: createBoundedPreviewDataUrl(check.mime, decoded),
        },
      };
    }
  }

  // 3. Allowlisted remote media URL (no blind redirects)
  const mediaUrl = extractMediaUrlCandidate(
    params.attempt.parsedJson,
    params.expectedKind,
  );
  if (mediaUrl) {
    try {
      const safeUrl = validateAllowlistedMediaUrl(
        mediaUrl,
        params.allowedHosts,
        { allowTestLocalhostHttp: params.allowTestLocalhostHttp },
      );
      const mediaRes = await params.fetchFn(safeUrl.toString(), {
        method: "GET",
        headers: buildAuthHeaders(params.provider, params.apiKey),
        redirect: "manual",
        signal: AbortSignal.timeout(POLL_REQUEST_TIMEOUT_MS),
      });
      if (!mediaRes.ok || (mediaRes.status >= 300 && mediaRes.status < 400)) {
        return {
          valid: false,
          mediaPreview: null,
          reason: `Generated ${params.expectedKind} URL returned HTTP ${mediaRes.status}.`,
        };
      }
      const fetched = await readResponseWithCap(mediaRes, params.maxBytes);
      if (fetched.truncated) {
        return {
          valid: false,
          mediaPreview: null,
          reason: `Fetched ${params.expectedKind} exceeded ${Math.round(params.maxBytes / (1024 * 1024))} MB cap.`,
        };
      }
      const check = validateGeneratedMediaBytes(
        fetched.rawBytes,
        params.expectedKind,
      );
      if (check.valid && check.mime) {
        return {
          valid: true,
          mediaPreview: {
            kind: params.expectedKind,
            mime: check.mime,
            byteLength: check.byteLength,
            dataUrl: createBoundedPreviewDataUrl(check.mime, fetched.rawBytes),
          },
        };
      }
      if (fetched.contentType.startsWith(`${params.expectedKind}/`)) {
        return {
          valid: true,
          mediaPreview: {
            kind: params.expectedKind,
            mime: fetched.contentType.split(";")[0] ?? `${params.expectedKind}/mp4`,
            byteLength: fetched.rawBytes.byteLength,
            dataUrl: createBoundedPreviewDataUrl(
              fetched.contentType.split(";")[0] ?? `${params.expectedKind}/mp4`,
              fetched.rawBytes,
            ),
          },
        };
      }
    } catch (err) {
      return {
        valid: false,
        mediaPreview: null,
        reason:
          err instanceof Error
            ? err.message
            : `Generated ${params.expectedKind} URL failed security validation.`,
      };
    }
  }

  return {
    valid: false,
    mediaPreview: null,
    reason: `Provider returned HTTP 200, but no valid ${params.expectedKind} payload was found.`,
  };
}

function buildEffectiveAllowedHosts(
  provider: Provider,
  explicitHosts?: string[],
): string[] {
  const hosts = new Set<string>(
    (explicitHosts ?? provider.allowed_hosts ?? [])
      .map((h) => h.trim().toLowerCase())
      .filter(Boolean),
  );
  try {
    hosts.add(new URL(provider.base_url).hostname.toLowerCase());
  } catch {
    // Ignore invalid base_url
  }
  return Array.from(hosts);
}

export async function executeCapabilityTest(
  options: ExecuteCapabilityTestOptions,
): Promise<TestResult> {
  const {
    provider,
    capability,
    listModelsCapability = null,
    asset = null,
    apiKey,
    extraSecrets = [],
    prompt,
    model: explicitModel,
    fetchFn = fetch,
    allowTestLocalhostHttp = false,
    allowedOrigins = [provider.base_url],
  } = options;

  const allowedHosts = buildEffectiveAllowedHosts(
    provider,
    options.allowedHosts,
  );
  const maxResponseBytes =
    capability.max_response_bytes ?? MAX_RESPONSE_BYTES;

  if (!isPhase4CapabilityEnabled(capability)) {
    return {
      capability: capability.key,
      status: "FAIL",
      httpStatus: null,
      latencyMs: 0,
      modelUsed: null,
      endpointUsed: null,
      preview: "",
      reason: `Capability "${capability.key}" is not supported.`,
      rawResponseRedacted: null,
    };
  }

  if (!capability.method || !capability.path) {
    return {
      capability: capability.key,
      status: "NOT_SUPPORTED",
      httpStatus: null,
      latencyMs: 0,
      modelUsed: null,
      endpointUsed: null,
      preview: "",
      reason:
        capability.confirmation_note ??
        "Endpoint needs confirmation before testing.",
      rawResponseRedacted: null,
    };
  }

  if (capability.asset_type && (!asset || asset.type !== capability.asset_type)) {
    return {
      capability: capability.key,
      status: "FAIL",
      httpStatus: null,
      latencyMs: 0,
      modelUsed: null,
      endpointUsed: null,
      preview: "",
      reason: `Required "${capability.asset_type}" test asset is not loaded.`,
      rawResponseRedacted: null,
    };
  }

  const sanitizedPrompt = sanitizePrompt(prompt, capability.key);
  let selectedModel: string | null = null;

  if (capability.key !== "list_models") {
    if (explicitModel && explicitModel.trim().length > 0) {
      selectedModel = validateModelIdentifier(explicitModel);
    } else if (
      listModelsCapability &&
      listModelsCapability.method &&
      listModelsCapability.path &&
      !capability.host
    ) {
      try {
        const listAttempt = await executeEndpointAttempt({
          provider,
          targetHost: null,
          method: listModelsCapability.method,
          pathTemplate: listModelsCapability.path,
          requestTemplate: null,
          asset: null,
          apiKey,
          extraSecrets,
          prompt: sanitizedPrompt,
          model: null,
          maxResponseBytes: MAX_RESPONSE_BYTES,
          timeoutMs: REQUEST_TIMEOUT_MS,
          fetchFn,
          allowedOrigins,
          allowedHosts,
          allowTestLocalhostHttp,
        });

        if (
          listAttempt.httpStatus !== null &&
          listAttempt.httpStatus >= 200 &&
          listAttempt.httpStatus < 300 &&
          listAttempt.parsedJson !== null
        ) {
          selectedModel = selectModelFromList(
            listAttempt.parsedJson,
            listModelsCapability.model_selection,
            capability.model_selection,
          );
        } else {
          selectedModel = capability.model_selection?.default_model ?? null;
        }
      } catch {
        selectedModel = capability.model_selection?.default_model ?? null;
      }
    } else {
      selectedModel = capability.model_selection?.default_model ?? null;
    }
  }

  const startedAt = performance.now();

  try {
    let activeAttempt = await executeEndpointAttempt({
      provider,
      targetHost: capability.host,
      method: capability.method,
      pathTemplate: capability.path,
      requestTemplate: capability.request_template,
      asset,
      apiKey,
      extraSecrets,
      prompt: sanitizedPrompt,
      model: selectedModel,
      maxResponseBytes,
      timeoutMs: REQUEST_TIMEOUT_MS,
      fetchFn,
      allowedOrigins,
      allowedHosts,
      allowTestLocalhostHttp,
    });

    let activeSuccessRule = capability.success_rule;
    let activeTemplate = capability.request_template;
    let fallbackUsedFrom: string | null = null;

    const fallbacks: FallbackEndpoint[] = capability.fallback_endpoints ?? [];
    if (activeAttempt.httpStatus === 404 && fallbacks.length > 0) {
      const primaryPath = activeAttempt.renderedPath;
      for (const fallback of fallbacks) {
        const fallbackAttempt = await executeEndpointAttempt({
          provider,
          targetHost: capability.host,
          method: fallback.method,
          pathTemplate: fallback.path,
          requestTemplate: fallback.request_template,
          asset,
          apiKey,
          extraSecrets,
          prompt: sanitizedPrompt,
          model: selectedModel,
          maxResponseBytes,
          timeoutMs: REQUEST_TIMEOUT_MS,
          fetchFn,
          allowedOrigins,
          allowedHosts,
          allowTestLocalhostHttp,
        });

        activeAttempt = fallbackAttempt;
        activeSuccessRule = fallback.success_rule;
        activeTemplate = fallback.request_template;
        fallbackUsedFrom = primaryPath;

        if (fallbackAttempt.httpStatus !== 404) {
          break;
        }
      }
    }

    const latencyMs = Math.max(0, Math.round(performance.now() - startedAt));

    const multipartFields =
      activeTemplate?.fields &&
      typeof activeTemplate.fields === "object" &&
      !Array.isArray(activeTemplate.fields)
        ? (activeTemplate.fields as Record<string, unknown>)
        : null;
    const rawTemplateModel =
      multipartFields && typeof multipartFields.model === "string"
        ? multipartFields.model
        : typeof activeTemplate?.model === "string"
          ? activeTemplate.model
          : null;

    const templateModel =
      rawTemplateModel && !rawTemplateModel.includes("{{model}}")
        ? rawTemplateModel
        : selectedModel;

    const safeEndpointUsed = redactSecret(
      capability.host
        ? `https://${capability.host}${activeAttempt.renderedPath}`
        : activeAttempt.renderedPath,
      apiKey,
      extraSecrets,
    );
    const safeModelUsed =
      templateModel !== null
        ? redactSecret(templateModel, apiKey, extraSecrets)
        : null;

    if (activeAttempt.redirected) {
      return {
        capability: capability.key,
        status: "FAIL",
        httpStatus: activeAttempt.httpStatus,
        latencyMs,
        modelUsed: safeModelUsed,
        endpointUsed: safeEndpointUsed,
        preview: "",
        reason:
          activeAttempt.transportError ??
          "Upstream returned a redirect; automatic redirects are disabled.",
        rawResponseRedacted: null,
      };
    }

    const providerDetail =
      activeAttempt.httpStatus !== null
        ? extractProviderErrorDetail(
            activeAttempt.parsedJson,
            activeAttempt.rawText,
            apiKey,
            extraSecrets,
          )
        : activeAttempt.transportError;

    const rawResponseRedacted = activeAttempt.parsedJson
      ? redactUnknown(
          scrubLargeBase64ForRawJson(activeAttempt.parsedJson),
          apiKey,
          extraSecrets,
        )
      : activeAttempt.rawBytes.byteLength > 0 && !activeAttempt.rawText
        ? {
            binaryMedia: true,
            contentType: activeAttempt.contentType,
            byteLength: activeAttempt.rawBytes.byteLength,
            truncated: activeAttempt.truncated,
          }
        : activeAttempt.rawText
          ? {
              rawText: redactSecret(
                activeAttempt.rawText,
                apiKey,
                extraSecrets,
              ),
              truncated: activeAttempt.truncated,
            }
          : null;

    // Async job handling (e.g. video_generation start)
    if (
      capability.async_job &&
      activeAttempt.httpStatus !== null &&
      activeAttempt.httpStatus >= 200 &&
      activeAttempt.httpStatus < 300
    ) {
      const jobStatusRaw = String(
        readJsonPath(activeAttempt.parsedJson, "status") ?? "",
      ).toLowerCase();

      if (
        jobStatusRaw !== "completed" &&
        jobStatusRaw !== "succeeded" &&
        jobStatusRaw !== "done"
      ) {
        const rawId =
          readJsonPath(activeAttempt.parsedJson, "id") ??
          readJsonPath(activeAttempt.parsedJson, "job_id") ??
          readJsonPath(activeAttempt.parsedJson, "name");
        const idStr =
          typeof rawId === "string"
            ? rawId.replace(/^(interactions|operations)\//, "")
            : "";

        try {
          const safeJobId = validateJobId(idStr, capability.job_id_pattern);
          const mappedStatus: TestStatus =
            jobStatusRaw === "in_progress" ||
            jobStatusRaw === "running" ||
            jobStatusRaw === "processing"
              ? "RUNNING"
              : "QUEUED";

          return {
            capability: capability.key,
            status: mappedStatus,
            httpStatus: activeAttempt.httpStatus,
            latencyMs,
            modelUsed: safeModelUsed,
            endpointUsed: safeEndpointUsed,
            preview: `Async job started (${safeJobId}).`,
            reason: `Async job accepted (${mappedStatus}); polling status.`,
            rawResponseRedacted,
            jobId: safeJobId,
            maxWaitMs: capability.max_wait_ms ?? 120_000,
          };
        } catch (err) {
          return {
            capability: capability.key,
            status: "FAIL",
            httpStatus: activeAttempt.httpStatus,
            latencyMs,
            modelUsed: safeModelUsed,
            endpointUsed: safeEndpointUsed,
            preview: "",
            reason:
              err instanceof Error
                ? err.message
                : "Provider returned an invalid async job ID.",
            rawResponseRedacted,
          };
        }
      }
    }

    const isTwoXx =
      activeAttempt.httpStatus !== null &&
      activeAttempt.httpStatus >= 200 &&
      activeAttempt.httpStatus < 300;
    const finishReason = isTwoXx
      ? readJsonPath(activeAttempt.parsedJson, "choices[0].finish_reason")
      : null;
    const hasAnyChoiceText =
      isTwoXx &&
      (isNonEmptyValue(
        readJsonPath(activeAttempt.parsedJson, "choices[0].message.content"),
      ) ||
        isNonEmptyValue(
          readJsonPath(
            activeAttempt.parsedJson,
            "choices[0].message.reasoning_content",
          ),
        ));
    const truncatedLengthWithOutput =
      finishReason === "length" && hasAnyChoiceText;

    const rulePassed =
      activeAttempt.httpStatus !== null &&
      evaluateSuccessRule(
        activeSuccessRule,
        activeAttempt.httpStatus,
        activeAttempt.parsedJson,
        activeAttempt.rawBytes.byteLength,
      );

    const readableTwoXxDetail =
      isTwoXx && !rulePassed && !truncatedLengthWithOutput
        ? typeof finishReason === "string" && finishReason.trim().length > 0
          ? `HTTP ${activeAttempt.httpStatus} but no usable output (content empty, finish_reason=${finishReason}).`
          : `HTTP ${activeAttempt.httpStatus} but no usable output (response did not match expected schema).`
        : providerDetail;

    let mapped = mapHttpStatusToResult({
      httpStatus: activeAttempt.httpStatus,
      timedOut: activeAttempt.timedOut,
      rulePassed,
      truncatedLengthWithOutput,
      providerDetail: readableTwoXxDetail,
      fallbackUsedFrom: rulePassed ? fallbackUsedFrom : null,
    });

    const fullOutputText = activeAttempt.timedOut
      ? ""
      : extractFullCapabilityOutputText(
          activeAttempt.parsedJson,
          activeAttempt.rawText,
          apiKey,
          extraSecrets,
        );

    let preview = activeAttempt.timedOut
      ? ""
      : extractPreview(
          capability.key,
          activeAttempt.parsedJson,
          activeAttempt.rawText,
          apiKey,
          extraSecrets,
        );

    let mediaPreview: MediaPreview | null | undefined;
    let receivedTranscript: string | null | undefined;
    let transcriptOverlap: number | null | undefined;
    let transcriptThreshold: number | null | undefined;

    if (
      (capability.key === "vision" || capability.key === "video_understanding") &&
      mapped.status === "PASS"
    ) {
      if (fullOutputText.trim().length === 0) {
        mapped = {
          status: "FAIL",
          reason: `Provider returned HTTP 200, but ${capability.key} description was empty.`,
        };
      }
    }

    if (capability.key === "embeddings" && mapped.status === "PASS") {
      const vec =
        readJsonPath(activeAttempt.parsedJson, "embedding.values") ??
        readJsonPath(activeAttempt.parsedJson, "data[0].embedding");
      if (
        !Array.isArray(vec) ||
        vec.length === 0 ||
        !vec.every((n) => typeof n === "number" && Number.isFinite(n))
      ) {
        mapped = {
          status: "FAIL",
          reason:
            "Provider returned HTTP 200, but embedding vector was missing or non-numeric.",
        };
      } else {
        preview = `Embedding vector returned (${vec.length} dimensions).`;
        mapped = {
          status: "PASS",
          reason: `Embeddings verified (${vec.length} numeric dimensions).`,
        };
      }
    }

    if (
      (capability.key === "image_generation" ||
        capability.key === "tts" ||
        capability.key === "video_generation") &&
      mapped.status === "PASS"
    ) {
      const expectedKind: MediaKind =
        capability.key === "image_generation"
          ? "image"
          : capability.key === "tts"
            ? "audio"
            : "video";

      const resolvedMedia = await resolveAndValidateMedia({
        expectedKind,
        attempt: activeAttempt,
        allowedHosts,
        maxBytes: maxResponseBytes,
        apiKey,
        provider,
        fetchFn,
        allowTestLocalhostHttp,
      });

      if (!resolvedMedia.valid || !resolvedMedia.mediaPreview) {
        mapped = {
          status: "FAIL",
          reason:
            resolvedMedia.reason ??
            `Generated ${expectedKind} failed validation.`,
        };
        preview = "";
      } else {
        mediaPreview = resolvedMedia.mediaPreview;
        preview = `Generated ${resolvedMedia.mediaPreview.mime} (${resolvedMedia.mediaPreview.byteLength.toLocaleString()} bytes).`;
        mapped = {
          status: "PASS",
          reason: `Generated valid ${resolvedMedia.mediaPreview.mime} (${resolvedMedia.mediaPreview.byteLength} bytes).`,
        };
      }
    }

    if (capability.key === "stt") {
      transcriptThreshold = STT_TRANSCRIPT_MATCH_THRESHOLD;
      const isHttp2xx =
        activeAttempt.httpStatus !== null &&
        activeAttempt.httpStatus >= 200 &&
        activeAttempt.httpStatus < 300;
      const redactedTranscript = isHttp2xx
        ? fullOutputText.slice(0, MAX_TRANSCRIPT_CHARS)
        : null;
      receivedTranscript = redactedTranscript;

      if (isHttp2xx) {
        const comparison = compareTranscript(
          asset?.expectedText,
          redactedTranscript ?? "",
          STT_TRANSCRIPT_MATCH_THRESHOLD,
        );
        transcriptOverlap = comparison.overlapRatio;
        const pct = Math.round(comparison.overlapRatio * 100);
        const minPct = Math.round(comparison.threshold * 100);

        if (rulePassed && comparison.passed) {
          mapped = {
            status: "PASS",
            reason: `Transcription verified with ${pct}% word overlap (threshold ${minPct}%).`,
          };
        } else {
          mapped = {
            status: "FAIL",
            reason: `HTTP ${activeAttempt.httpStatus} responded but transcript did not match (${pct}% word overlap; threshold ${minPct}%).`,
          };
        }
      }
    }

    return {
      capability: capability.key,
      status: mapped.status,
      httpStatus: activeAttempt.httpStatus,
      latencyMs,
      modelUsed: safeModelUsed,
      endpointUsed: safeEndpointUsed,
      preview,
      reason: redactSecret(mapped.reason, apiKey, extraSecrets),
      rawResponseRedacted,
      expectedText:
        capability.key === "stt" ? (asset?.expectedText ?? null) : undefined,
      receivedTranscript,
      transcriptOverlap,
      transcriptThreshold,
      mediaPreview,
    };
  } catch (err) {
    const latencyMs = Math.max(0, Math.round(performance.now() - startedAt));
    const safeMessage = redactSecret(
      err instanceof Error ? err.message : "Test execution failed.",
      apiKey,
      extraSecrets,
    );
    return {
      capability: capability.key,
      status: "FAIL",
      httpStatus: null,
      latencyMs,
      modelUsed: selectedModel
        ? redactSecret(selectedModel, apiKey, extraSecrets)
        : null,
      endpointUsed: null,
      preview: "",
      reason: safeMessage,
      rawResponseRedacted: null,
      expectedText:
        capability.key === "stt" ? (asset?.expectedText ?? null) : undefined,
      receivedTranscript: capability.key === "stt" ? null : undefined,
    };
  }
}

export async function executeJobPoll(
  options: ExecuteJobPollOptions,
): Promise<TestResult> {
  const {
    provider,
    capability,
    apiKey,
    jobId,
    extraSecrets = [],
    fetchFn = fetch,
    allowTestLocalhostHttp = false,
    allowedOrigins = [provider.base_url],
  } = options;

  const allowedHosts = buildEffectiveAllowedHosts(
    provider,
    options.allowedHosts,
  );
  const maxResponseBytes =
    capability.max_response_bytes ?? MAX_MEDIA_RESPONSE_BYTES;

  if (!capability.async_job || !capability.poll_path) {
    return {
      capability: capability.key,
      status: "FAIL",
      httpStatus: null,
      latencyMs: 0,
      modelUsed: capability.model_selection?.default_model ?? null,
      endpointUsed: null,
      preview: "",
      reason: "Capability does not support async status polling.",
      rawResponseRedacted: null,
    };
  }

  let validatedJobId: string;
  try {
    validatedJobId = validateJobId(jobId, capability.job_id_pattern);
  } catch (err) {
    return {
      capability: capability.key,
      status: "FAIL",
      httpStatus: null,
      latencyMs: 0,
      modelUsed: capability.model_selection?.default_model ?? null,
      endpointUsed: null,
      preview: "",
      reason: err instanceof Error ? err.message : "Invalid job identifier.",
      rawResponseRedacted: null,
    };
  }

  const pollPath = capability.poll_path
    .replace("{id}", validatedJobId)
    .replace("{job_id}", validatedJobId);
  const startedAt = performance.now();

  const attempt = await executeEndpointAttempt({
    provider,
    targetHost: capability.host,
    method: "GET",
    pathTemplate: pollPath,
    requestTemplate: null,
    asset: null,
    apiKey,
    extraSecrets,
    prompt: "",
    model: null,
    maxResponseBytes,
    timeoutMs: POLL_REQUEST_TIMEOUT_MS,
    fetchFn,
    allowedOrigins,
    allowedHosts,
    allowTestLocalhostHttp,
  });

  const latencyMs = Math.max(0, Math.round(performance.now() - startedAt));
  const safeEndpointUsed = redactSecret(
    capability.host
      ? `https://${capability.host}${attempt.renderedPath}`
      : attempt.renderedPath,
    apiKey,
    extraSecrets,
  );
  const safeModel = capability.model_selection?.default_model ?? null;

  const rawResponseRedacted = attempt.parsedJson
    ? redactUnknown(
        scrubLargeBase64ForRawJson(attempt.parsedJson),
        apiKey,
        extraSecrets,
      )
    : attempt.rawText
      ? { rawText: redactSecret(attempt.rawText, apiKey, extraSecrets) }
      : null;

  if (attempt.timedOut || attempt.httpStatus === null || attempt.httpStatus >= 400) {
    const providerDetail =
      attempt.httpStatus !== null
        ? extractProviderErrorDetail(
            attempt.parsedJson,
            attempt.rawText,
            apiKey,
            extraSecrets,
          )
        : attempt.transportError;
    const mapped = mapHttpStatusToResult({
      httpStatus: attempt.httpStatus,
      timedOut: attempt.timedOut,
      rulePassed: false,
      providerDetail,
    });
    return {
      capability: capability.key,
      status: mapped.status,
      httpStatus: attempt.httpStatus,
      latencyMs,
      modelUsed: safeModel,
      endpointUsed: safeEndpointUsed,
      preview: "",
      reason: redactSecret(mapped.reason, apiKey, extraSecrets),
      rawResponseRedacted,
      jobId: validatedJobId,
    };
  }

  const stateStr = String(
    readJsonPath(attempt.parsedJson, "status") ??
      readJsonPath(attempt.parsedJson, "state") ??
      "",
  ).toLowerCase();

  if (stateStr === "queued" || stateStr === "pending") {
    return {
      capability: capability.key,
      status: "QUEUED",
      httpStatus: attempt.httpStatus,
      latencyMs,
      modelUsed: safeModel,
      endpointUsed: safeEndpointUsed,
      preview: `Job ${validatedJobId} is queued.`,
      reason: "Job is queued on provider.",
      rawResponseRedacted,
      jobId: validatedJobId,
    };
  }

  if (
    stateStr === "in_progress" ||
    stateStr === "running" ||
    stateStr === "processing"
  ) {
    return {
      capability: capability.key,
      status: "RUNNING",
      httpStatus: attempt.httpStatus,
      latencyMs,
      modelUsed: safeModel,
      endpointUsed: safeEndpointUsed,
      preview: `Job ${validatedJobId} is running.`,
      reason: "Job is currently running on provider.",
      rawResponseRedacted,
      jobId: validatedJobId,
    };
  }

  if (
    stateStr === "failed" ||
    stateStr === "error" ||
    stateStr === "cancelled" ||
    stateStr === "canceled"
  ) {
    const detail = extractProviderErrorDetail(
      attempt.parsedJson,
      attempt.rawText,
      apiKey,
      extraSecrets,
    );
    return {
      capability: capability.key,
      status: "FAIL",
      httpStatus: attempt.httpStatus,
      latencyMs,
      modelUsed: safeModel,
      endpointUsed: safeEndpointUsed,
      preview: "",
      reason: detail
        ? `Async job failed: ${detail}`
        : `Async job ended with status "${stateStr}".`,
      rawResponseRedacted,
      jobId: validatedJobId,
    };
  }

  if (
    stateStr === "completed" ||
    stateStr === "succeeded" ||
    stateStr === "done"
  ) {
    const resolvedMedia = await resolveAndValidateMedia({
      expectedKind: "video",
      attempt,
      allowedHosts,
      maxBytes: maxResponseBytes,
      apiKey,
      provider,
      fetchFn,
      allowTestLocalhostHttp,
    });

    if (!resolvedMedia.valid || !resolvedMedia.mediaPreview) {
      return {
        capability: capability.key,
        status: "FAIL",
        httpStatus: attempt.httpStatus,
        latencyMs,
        modelUsed: safeModel,
        endpointUsed: safeEndpointUsed,
        preview: "",
        reason:
          resolvedMedia.reason ??
          "Job completed, but no valid video output was returned.",
        rawResponseRedacted,
        jobId: validatedJobId,
      };
    }

    return {
      capability: capability.key,
      status: "PASS",
      httpStatus: attempt.httpStatus,
      latencyMs,
      modelUsed: safeModel,
      endpointUsed: safeEndpointUsed,
      preview: `Generated ${resolvedMedia.mediaPreview.mime} (${resolvedMedia.mediaPreview.byteLength.toLocaleString()} bytes).`,
      reason: `Video job completed and returned valid ${resolvedMedia.mediaPreview.mime}.`,
      rawResponseRedacted,
      mediaPreview: resolvedMedia.mediaPreview,
      jobId: validatedJobId,
    };
  }

  return {
    capability: capability.key,
    status: "RUNNING",
    httpStatus: attempt.httpStatus,
    latencyMs,
    modelUsed: safeModel,
    endpointUsed: safeEndpointUsed,
    preview: `Job ${validatedJobId} status: ${stateStr || "in_progress"}.`,
    reason: `Waiting on provider status (${stateStr || "unknown"}).`,
    rawResponseRedacted,
    jobId: validatedJobId,
  };
}

import { collectSecrets, sensitiveField } from "@/lib/security/credentials";
import http from "node:http";
import https from "node:https";
import { z } from "zod";
import {
  type DnsLookupFn,
  validateAndPinCustomUrl,
  validateCustomHeaderName,
  validateCustomHeaderValue,
} from "@/lib/security/custom-ssrf";
import { redactSecret, redactUnknown } from "@/lib/security/redaction";
import { mapHttpStatusToResult, type TestStatus } from "@/lib/test-engine/status";

export const CUSTOM_TIMEOUT_MS = 15_000;
export const CUSTOM_MAX_REQUEST_BODY_BYTES = 64 * 1024; // 64 KB
export const CUSTOM_MAX_RESPONSE_BYTES = 1024 * 1024; // 1 MB
export const CUSTOM_MAX_PREVIEW_CHARS = 300;

const SENSITIVE_RESPONSE_HEADERS = new Set([
  "set-cookie",
  "authorization",
  "proxy-authorization",
  "x-api-key",
  "www-authenticate",
  "proxy-authenticate",
]);

export const customRequestSchema = z
  .object({
    name: z.string().trim().max(100).optional(),
    method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE"]),
    url: z.string().trim().min(1, "URL is required.").max(2048),
    authType: z.enum(["none", "bearer", "api_key_header", "query_param"]),
    authHeaderName: z.string().trim().max(128).optional(),
    authValue: z.string().max(1024).optional(),
    headers: z
      .array(
        z
          .object({
            key: z.string().trim().min(1).max(128),
            value: z.string().max(2048),
          })
          .strict(),
      )
      .max(20)
      .optional(),
    queryParams: z
      .array(
        z
          .object({
            key: z.string().trim().min(1).max(128),
            value: z.string().max(2048),
          })
          .strict(),
      )
      .max(25)
      .optional(),
    body: z.string().max(CUSTOM_MAX_REQUEST_BODY_BYTES).optional(),
    costConfirmed: z.boolean().optional(),
    captchaToken: z.string().max(4096).optional(),
  })
  .strict();

export type CustomRequestInput = z.infer<typeof customRequestSchema>;

export interface CustomTestResult {
  name: string;
  method: string;
  targetOrigin: string;
  status: TestStatus;
  httpStatus: number | null;
  latencyMs: number;
  reason: string;
  preview: string;
  responseHeaders: Record<string, string>;
  rawBodyRedacted: unknown;
  truncated: boolean;
  redirectLocation: string | null;
  redirectBlocked: boolean;
  captchaMode?: "enforced" | "dev-bypass" | null;
}

export interface ExecuteCustomRequestOptions {
  input: CustomRequestInput;
  dnsLookup?: DnsLookupFn;
  allowTestLocalhostHttp?: boolean;
  timeoutMs?: number;
  maxResponseBytes?: number;
}

function setHeaderCaseInsensitive(
  headers: Record<string, string>,
  name: string,
  value: string,
): void {
  const targetLower = name.toLowerCase();
  for (const existing of Object.keys(headers)) {
    if (existing.toLowerCase() === targetLower) {
      delete headers[existing];
    }
  }
  headers[name] = value;
}

function hasHeaderCaseInsensitive(
  headers: Record<string, string>,
  name: string,
): boolean {
  const targetLower = name.toLowerCase();
  return Object.keys(headers).some((k) => k.toLowerCase() === targetLower);
}
function redactResponseHeaders(
  headers: http.IncomingHttpHeaders,
  secrets: string[],
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, rawVal] of Object.entries(headers)) {
    if (rawVal === undefined) continue;
    const lower = key.toLowerCase();
    if (sensitiveField(lower) || SENSITIVE_RESPONSE_HEADERS.has(lower) || lower === "location") {
      out[key] = "[REDACTED]";
      continue;
    }
    const strVal = Array.isArray(rawVal) ? rawVal.join(", ") : rawVal;
    out[redactSecret(key, "", secrets)] = redactSecret(strVal, "", secrets);
  }
  return out;
}

function buildPinnedLookup(
  pinnedIp: string,
  pinnedFamily: 4 | 6,
): NonNullable<http.RequestOptions["lookup"]> {
  return ((
    _hostname: string,
    options: unknown,
    callback: (...args: unknown[]) => void,
  ) => {
    const opts =
      options && typeof options === "object"
        ? (options as { all?: boolean })
        : undefined;
    if (opts?.all) {
      callback(null, [{ address: pinnedIp, family: pinnedFamily }]);
      return;
    }
    callback(null, pinnedIp, pinnedFamily);
  }) as NonNullable<http.RequestOptions["lookup"]>;
}

function truncatePreview(text: string): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= CUSTOM_MAX_PREVIEW_CHARS) return clean;
  return `${clean.slice(0, CUSTOM_MAX_PREVIEW_CHARS - 3).trimEnd()}...`;
}

export async function executeCustomRequest(
  options: ExecuteCustomRequestOptions,
): Promise<CustomTestResult> {
  const {
    input,
    dnsLookup,
    allowTestLocalhostHttp = false,
    timeoutMs = CUSTOM_TIMEOUT_MS,
    maxResponseBytes = CUSTOM_MAX_RESPONSE_BYTES,
  } = options;

  const authValue = input.authValue?.trim() ?? "";
  const displayName = input.name?.trim() || "Custom API Request";

  const pinnedTarget = await validateAndPinCustomUrl(input.url, {
    dnsLookup,
    allowTestLocalhostHttp,
  });

  // Append user query parameters safely
  for (const qp of input.queryParams ?? []) {
    if (qp.key.trim()) {
      pinnedTarget.url.searchParams.append(qp.key.trim(), qp.value);
    }
  }

  const outboundHeaders: Record<string, string> = {
    Host: pinnedTarget.url.host,
    Accept: "application/json, text/plain, */*",
  };

  for (const hdr of input.headers ?? []) {
    validateCustomHeaderName(hdr.key);
    validateCustomHeaderValue(hdr.value);
    if (
      hdr.key.trim().toLowerCase() === "content-type" &&
      hdr.value.toLowerCase().includes("multipart/form-data")
    ) {
      throw new Error("Multipart file uploads are not allowed in Custom Mode.");
    }
    setHeaderCaseInsensitive(outboundHeaders, hdr.key.trim(), hdr.value);
  }

  if (input.authType === "bearer" && authValue) {
    validateCustomHeaderValue(authValue);
    setHeaderCaseInsensitive(outboundHeaders, "Authorization", `Bearer ${authValue}`);
  } else if (input.authType === "api_key_header" && authValue) {
    const headerName = input.authHeaderName?.trim() || "x-api-key";
    validateCustomHeaderName(headerName);
    validateCustomHeaderValue(authValue);
    setHeaderCaseInsensitive(outboundHeaders, headerName, authValue);
  } else if (input.authType === "query_param" && authValue) {
    const paramName = input.authHeaderName?.trim() || "api_key";
    pinnedTarget.url.searchParams.set(paramName, authValue);
  }

  let bodyBuffer: Buffer | null = null;
  if (input.method !== "GET" && input.body && input.body.length > 0) {
    bodyBuffer = Buffer.from(input.body, "utf8");
    if (bodyBuffer.byteLength > CUSTOM_MAX_REQUEST_BODY_BYTES) {
      throw new Error("Request body exceeds 64 KB limit.");
    }
    setHeaderCaseInsensitive(
      outboundHeaders,
      "Content-Length",
      String(bodyBuffer.byteLength),
    );
    if (!hasHeaderCaseInsensitive(outboundHeaders, "content-type")) {
      const trimmedBody = input.body.trim();
      setHeaderCaseInsensitive(
        outboundHeaders,
        "Content-Type",
        trimmedBody.startsWith("{") || trimmedBody.startsWith("[")
          ? "application/json"
          : "text/plain; charset=utf-8",
      );
    }
  }

  const startedAt = performance.now();

  const rawResult = await new Promise<{
    httpStatus: number | null;
    timedOut: boolean;
    headers: http.IncomingHttpHeaders;
    rawText: string;
    truncated: boolean;
    transportError: string | null;
  }>((resolve) => {
    const isHttps = pinnedTarget.url.protocol === "https:";
    const port = pinnedTarget.url.port
      ? Number.parseInt(pinnedTarget.url.port, 10)
      : isHttps
        ? 443
        : 80;

    const reqOptions: https.RequestOptions = {
      protocol: pinnedTarget.url.protocol,
      hostname: pinnedTarget.originalHostname,
      port,
      method: input.method,
      path: `${pinnedTarget.url.pathname}${pinnedTarget.url.search}`,
      headers: outboundHeaders,
      lookup: buildPinnedLookup(
        pinnedTarget.pinnedIp,
        pinnedTarget.pinnedFamily,
      ),
      servername: isHttps ? pinnedTarget.originalHostname : undefined,
      timeout: timeoutMs,
    };

    let settled = false;
    const transport = isHttps ? https : http;
    const timerRef: { id?: NodeJS.Timeout } = {};
    const finish = (val: {
      httpStatus: number | null;
      timedOut: boolean;
      headers: http.IncomingHttpHeaders;
      rawText: string;
      truncated: boolean;
      transportError: string | null;
    }) => {
      if (settled) return;
      settled = true;
      if (timerRef.id) clearTimeout(timerRef.id);
      resolve(val);
    };

    const req = transport.request(reqOptions, (res) => {
      const chunks: Buffer[] = [];
      let totalBytes = 0;
      let truncated = false;

      res.on("data", (chunk: Buffer) => {
        if (totalBytes + chunk.byteLength > maxResponseBytes) {
          const remaining = maxResponseBytes - totalBytes;
          if (remaining > 0) {
            chunks.push(chunk.subarray(0, remaining));
            totalBytes += remaining;
          }
          truncated = true;
          res.destroy();
          return;
        }
        chunks.push(chunk);
        totalBytes += chunk.byteLength;
      });

      res.on("close", () => {
        const combined = Buffer.concat(chunks, totalBytes);
        finish({
          httpStatus: res.statusCode ?? null,
          timedOut: false,
          headers: res.headers,
          rawText: combined.toString("utf8"),
          truncated,
          transportError: null,
        });
      });

      res.on("end", () => {
        const combined = Buffer.concat(chunks, totalBytes);
        finish({
          httpStatus: res.statusCode ?? null,
          timedOut: false,
          headers: res.headers,
          rawText: combined.toString("utf8"),
          truncated,
          transportError: null,
        });
      });
    });

    timerRef.id = setTimeout(() => {
      req.destroy(new Error("Request wall-clock deadline exceeded."));
      finish({
        httpStatus: null,
        timedOut: true,
        headers: {},
        rawText: "",
        truncated: false,
        transportError: "Request timed out after 15 seconds.",
      });
    }, timeoutMs);

    req.on("timeout", () => {
      req.destroy(new Error("Request timed out."));
      finish({
        httpStatus: null,
        timedOut: true,
        headers: {},
        rawText: "",
        truncated: false,
        transportError: "Request timed out after 15 seconds.",
      });
    });

    req.on("error", (err) => {
      finish({
        httpStatus: null,
        timedOut: false,
        headers: {},
        rawText: "",
        truncated: false,
        transportError: redactSecret(err.message, authValue),
      });
    });

    if (bodyBuffer) {
      req.write(bodyBuffer);
    }
    req.end();
  });

  const latencyMs = Math.max(0, Math.round(performance.now() - startedAt));
  const raw = rawResult.rawText.trim();
  let parsedJson: unknown;
  let malformedJson = false;
  if (raw) {
    try { parsedJson = JSON.parse(raw); }
    catch {
      malformedJson = raw.startsWith("{") || raw.startsWith("[") || /json/i.test(rawResult.headers["content-type"] ?? "");
    }
  }
  // Never preview fragments of JSON that could split a credential across the byte cap.
  const secrets = collectSecrets(input, parsedJson);
  const clean = (text: string) => redactSecret(text, "", secrets);
  const safeResponseHeaders = redactResponseHeaders(rawResult.headers, secrets);

  // Redirect handling: never auto-follow; validate target Location
  let redirectLocation: string | null = null;
  let redirectBlocked = false;
  if (
    rawResult.httpStatus !== null &&
    rawResult.httpStatus >= 300 &&
    rawResult.httpStatus < 400
  ) {
    const rawLoc = rawResult.headers.location;
    const locStr = Array.isArray(rawLoc) ? rawLoc[0] : rawLoc;
    if (locStr) {
      try {
        const resolved = new URL(locStr, pinnedTarget.url).toString();
        await validateAndPinCustomUrl(resolved, {
          dnsLookup,
          allowTestLocalhostHttp,
        });
        const target = new URL(resolved);
        redirectLocation = clean(target.origin + target.pathname);
      } catch {
        redirectBlocked = true;
        redirectLocation = null;
      }
    }

    return {
      name: clean(displayName),
      method: input.method,
      targetOrigin: pinnedTarget.url.origin,
      status: "FAIL",
      httpStatus: rawResult.httpStatus,
      latencyMs,
      reason: redirectBlocked
        ? `Upstream returned HTTP ${rawResult.httpStatus} redirect to a disallowed or private target (blocked by SSRF policy).`
        : `Upstream returned HTTP ${rawResult.httpStatus} redirect (not followed automatically).`,
      preview: "",
      responseHeaders: safeResponseHeaders,
      rawBodyRedacted: null,
      truncated: rawResult.truncated,
      redirectLocation,
      redirectBlocked,
    };
  }

  const rulePassed =
    rawResult.httpStatus !== null &&
    rawResult.httpStatus >= 200 &&
    rawResult.httpStatus < 300;

  const mapped = mapHttpStatusToResult({
    httpStatus: rawResult.httpStatus,
    timedOut: rawResult.timedOut,
    rulePassed,
    providerDetail: rawResult.transportError,
  });

  const safeRawBody = malformedJson || rawResult.truncated
    ? "[Response omitted: incomplete or invalid data]"
    : parsedJson !== undefined
      ? redactUnknown(parsedJson, "", secrets)
      : raw ? clean(rawResult.rawText) : null;
  const preview = safeRawBody == null ? "" : truncatePreview(
    typeof safeRawBody === "string" ? safeRawBody : JSON.stringify(safeRawBody),
  );

  return {
    name: clean(displayName),
    method: input.method,
    targetOrigin: pinnedTarget.url.origin,
    status: mapped.status,
    httpStatus: rawResult.httpStatus,
    latencyMs,
    reason: clean(mapped.reason),
    preview,
    responseHeaders: safeResponseHeaders,
    rawBodyRedacted: safeRawBody,
    truncated: rawResult.truncated,
    redirectLocation: null,
    redirectBlocked: false,
  };
}

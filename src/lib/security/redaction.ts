import { sensitiveField } from "./credentials";

const REDACTED = "[REDACTED]";

function buildSubstringRanges(
  text: string,
  secret: string,
  minChunkLen: number,
): Array<[number, number]> {
  const ranges: Array<[number, number]> = [];
  if (!secret || !text) return ranges;

  const normalizedSecret = secret.trim();
  const candidates = new Set([secret, normalizedSecret].filter(Boolean));

  for (const cand of candidates) {
    // Always redact exact full key match first
    let idx = text.indexOf(cand);
    while (idx !== -1) {
      ranges.push([idx, idx + cand.length]);
      idx = text.indexOf(cand, idx + 1);
    }

    // Redact any contiguous substring of the key of length >= minChunkLen
    if (cand.length >= minChunkLen && cand.length <= 1024 && text.length >= minChunkLen) {
      const seenChunks = new Set<string>();
      for (let start = 0; start <= cand.length - minChunkLen; start++) {
        const chunk = cand.slice(start, start + minChunkLen);
        if (seenChunks.has(chunk)) continue;
        seenChunks.add(chunk);

        let pos = text.indexOf(chunk);
        while (pos !== -1) {
          // Extend match greedily if more of the secret follows
          let end = pos + minChunkLen;
          let candIdx = start + minChunkLen;
          while (
            end < text.length &&
            candIdx < cand.length &&
            text[end] === cand[candIdx]
          ) {
            end++;
            candIdx++;
          }
          ranges.push([pos, end]);
          pos = text.indexOf(chunk, pos + 1);
        }
      }
    }
  }

  return ranges;
}

function mergeRanges(ranges: Array<[number, number]>): Array<[number, number]> {
  if (ranges.length === 0) return [];
  const sorted = [...ranges].sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  const merged: Array<[number, number]> = [sorted[0]];
  for (let i = 1; i < sorted.length; i++) {
    const [start, end] = sorted[i];
    const last = merged[merged.length - 1];
    if (start <= last[1]) {
      last[1] = Math.max(last[1], end);
    } else {
      merged.push([start, end]);
    }
  }
  return merged;
}

function applyRanges(text: string, ranges: Array<[number, number]>): string {
  if (ranges.length === 0) return text;
  const merged = mergeRanges(ranges);
  let out = "";
  let cursor = 0;
  for (const [start, end] of merged) {
    out += text.slice(cursor, start) + REDACTED;
    cursor = end;
  }
  out += text.slice(cursor);
  return out;
}

function redactTextForSingleSecret(text: string, secret: string): string {
  const trimmedKey = secret.trim();
  if (!trimmedKey || !text) return text;

  let result = text;
  const encodedVariants = new Set<string>([trimmedKey, secret]);
  try {
    const uriComp = encodeURIComponent(trimmedKey);
    encodedVariants.add(uriComp);
    encodedVariants.add(uriComp.replace(/%20/g, "+"));
  } catch {
    // Ignore encoding errors
  }
  try {
    const encoded = typeof Buffer !== "undefined"
      ? Buffer.from(trimmedKey, "utf8").toString("base64")
      : btoa(Array.from(new TextEncoder().encode(trimmedKey), (n) => String.fromCharCode(n)).join(""));
    encodedVariants.add(encoded);
  } catch {
    // Ignore encoding errors
  }

  for (const variant of encodedVariants) {
    if (variant.length >= 4) {
      result = result.replaceAll(variant, REDACTED);
    }
  }

  const minChunkLen = trimmedKey.length >= 8 ? 6 : trimmedKey.length;
  const ranges = buildSubstringRanges(result, trimmedKey, minChunkLen);
  return applyRanges(result, ranges);
}

/**
 * Redacts the provided API key (plus any extra server secrets such as service
 * role tokens), URL/Base64 variants, >=6-char substrings, and common token patterns.
 */
export function redactSecret(
  text: string,
  apiKey: string,
  extraSecrets: string[] = [],
): string {
  if (!text) return text;

  let result = text;
  const allSecrets = [apiKey, ...extraSecrets].filter(
    (s) => typeof s === "string" && s.trim().length > 0,
  );

  for (const secret of allSecrets) {
    result = redactTextForSingleSecret(result, secret);
  }

  result = result.replace(/([?&])([\w.-]{1,80})=([^&#\s"']*)/g,
    (original, sep, name) => sensitiveField(name) ? sep + name + "=" + REDACTED : original);
  // Cover stringified JSON, form data and plain-text header echoes.
  result = result.replace(
    /(["']?[\w.-]{1,80}["']?\s*[:=]\s*)("(?:\\.|[^"\\])*"|'[^']*'|[^&\s,;}]+)/g,
    (match, prefix: string, value: string) => {
      const key = prefix.split(/[:=]/, 1)[0].replace(/["']/g, "");
      if (!sensitiveField(key) || /^(?:Bearer|Basic|Token)$/i.test(value)) return match;
      return prefix + (value.startsWith('"') ? '"[REDACTED]"' : REDACTED);
    },
  );
  // Mask common header and provider key formats as defense in depth
  result = result
    .replace(/\b((?:Bearer|Basic)\s+)[A-Za-z0-9._~+/=-]{6,}/gi, `$1${REDACTED}`)
    .replace(
      /\b(sk-[A-Za-z0-9_-]{8,}|nvapi-[A-Za-z0-9_-]{8,}|AIza[0-9A-Za-z_-]{8,}|sb_secret_[A-Za-z0-9_-]{8,}|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,})\b/g,
      REDACTED,
    );

  return result;
}

function redactUnknownRecursive(
  value: unknown,
  apiKey: string,
  extraSecrets: string[],
  seen: WeakSet<object>,
): unknown {
  if (value === null || value === undefined) return value;

  if (typeof value === "string") {
    return redactSecret(value, apiKey, extraSecrets);
  }

  if (typeof value === "number" || typeof value === "boolean") {
    return value;
  }

  if (value instanceof Error) {
    return {
      name: redactSecret(value.name, apiKey, extraSecrets),
      message: redactSecret(value.message, apiKey, extraSecrets),
    };
  }

  if (Array.isArray(value)) {
    if (seen.has(value)) return "[Circular]";
    seen.add(value);
    return value.map((item) =>
      redactUnknownRecursive(item, apiKey, extraSecrets, seen),
    );
  }

  if (typeof value === "object") {
    if (seen.has(value)) return "[Circular]";
    seen.add(value);

    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      const safeKey = redactSecret(k, apiKey, extraSecrets);
      if (sensitiveField(k)) {
        out[safeKey] = REDACTED;
      } else {
        out[safeKey] = redactUnknownRecursive(v, apiKey, extraSecrets, seen);
      }
    }
    return out;
  }

  return redactSecret(String(value), apiKey, extraSecrets);
}

/**
 * Recursively redacts API keys, extra server secrets, substrings, and
 * sensitive header values across nested objects, arrays, and Error instances.
 */
export function redactUnknown(
  value: unknown,
  apiKey: string,
  extraSecrets: string[] = [],
): unknown {
  return redactUnknownRecursive(value, apiKey, extraSecrets, new WeakSet());
}

export type MediaKind = "image" | "audio" | "video";

export interface MediaValidationResult {
  valid: boolean;
  kind: MediaKind | null;
  mime: string | null;
  byteLength: number;
  reason?: string;
}

export const MAX_INLINE_PREVIEW_BYTES = 200 * 1024; // 200 KB max preview data URL

function hasPrefix(bytes: Uint8Array, prefix: number[], offset = 0): boolean {
  if (bytes.length < offset + prefix.length) return false;
  for (let i = 0; i < prefix.length; i++) {
    if (bytes[offset + i] !== prefix[i]) return false;
  }
  return true;
}

function hasAscii(bytes: Uint8Array, text: string, offset = 0): boolean {
  if (bytes.length < offset + text.length) return false;
  for (let i = 0; i < text.length; i++) {
    if (bytes[offset + i] !== text.charCodeAt(i)) return false;
  }
  return true;
}

/**
 * Inspects file magic bytes to identify image, audio, or video formats without
 * trusting filename extensions or Content-Type headers alone.
 */
export function detectMediaFromMagicBytes(bytes: Uint8Array): {
  kind: MediaKind | null;
  mime: string | null;
} {
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (hasPrefix(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return { kind: "image", mime: "image/png" };
  }

  // JPEG: FF D8 FF
  if (hasPrefix(bytes, [0xff, 0xd8, 0xff])) {
    return { kind: "image", mime: "image/jpeg" };
  }

  // GIF: GIF87a / GIF89a
  if (hasAscii(bytes, "GIF87a") || hasAscii(bytes, "GIF89a")) {
    return { kind: "image", mime: "image/gif" };
  }

  // RIFF container: WEBP (image) or WAVE (audio)
  if (hasAscii(bytes, "RIFF", 0)) {
    if (hasAscii(bytes, "WEBP", 8)) {
      return { kind: "image", mime: "image/webp" };
    }
    if (hasAscii(bytes, "WAVE", 8)) {
      return { kind: "audio", mime: "audio/wav" };
    }
  }

  // MP3: ID3 tag or MPEG frame sync (FF FB / FF F3 / FF F2)
  if (
    hasAscii(bytes, "ID3") ||
    hasPrefix(bytes, [0xff, 0xfb]) ||
    hasPrefix(bytes, [0xff, 0xf3]) ||
    hasPrefix(bytes, [0xff, 0xf2])
  ) {
    return { kind: "audio", mime: "audio/mpeg" };
  }

  // OGG / Opus
  if (hasAscii(bytes, "OggS")) {
    return { kind: "audio", mime: "audio/ogg" };
  }

  // FLAC
  if (hasAscii(bytes, "fLaC")) {
    return { kind: "audio", mime: "audio/flac" };
  }

  // MP4: 'ftyp' box at offset 4
  if (hasAscii(bytes, "ftyp", 4)) {
    return { kind: "video", mime: "video/mp4" };
  }

  // WebM / Matroska: 1A 45 DF A3
  if (hasPrefix(bytes, [0x1a, 0x45, 0xdf, 0xa3])) {
    return { kind: "video", mime: "video/webm" };
  }

  return { kind: null, mime: null };
}

export function validateGeneratedMediaBytes(
  bytes: Uint8Array,
  expectedKind: MediaKind,
): MediaValidationResult {
  const minBytes =
    expectedKind === "image" ? 64 : expectedKind === "audio" ? 44 : 128;
  if (bytes.byteLength < minBytes) {
    return {
      valid: false,
      kind: null,
      mime: null,
      byteLength: bytes.byteLength,
      reason: `Returned ${expectedKind} payload is too small (${bytes.byteLength} bytes).`,
    };
  }

  const detected = detectMediaFromMagicBytes(bytes);
  if (detected.kind !== expectedKind || !detected.mime) {
    return {
      valid: false,
      kind: detected.kind,
      mime: detected.mime,
      byteLength: bytes.byteLength,
      reason: `Payload failed ${expectedKind} magic-byte validation.`,
    };
  }

  return {
    valid: true,
    kind: detected.kind,
    mime: detected.mime,
    byteLength: bytes.byteLength,
  };
}

export function decodeBase64Bytes(rawBase64: string): Uint8Array | null {
  const cleaned = rawBase64
    .trim()
    .replace(/^data:[^;]+;base64,/i, "")
    .replace(/\s+/g, "");
  if (!cleaned) return null;
  try {
    const buf = Buffer.from(cleaned, "base64");
    return buf.byteLength > 0 ? new Uint8Array(buf) : null;
  } catch {
    return null;
  }
}

export function createBoundedPreviewDataUrl(
  mime: string,
  bytes: Uint8Array,
): string | null {
  if (bytes.byteLength > MAX_INLINE_PREVIEW_BYTES) {
    return null;
  }
  return `data:${mime};base64,${Buffer.from(bytes).toString("base64")}`;
}

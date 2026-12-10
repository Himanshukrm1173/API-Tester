export interface ProviderReportInput {
  slug: string;
  name: string;
  base_url: string;
}

export interface ProviderReportMediaItem {
  mediaPreview?: {
    mime: string;
    byteLength: number;
  } | null;
  rawResponseRedacted?: unknown;
}

export function compactNumericArraysForExport(
  value: unknown,
  maxLength = 32,
): unknown {
  if (Array.isArray(value)) {
    if (
      value.length > maxLength &&
      value.every((item) => typeof item === "number")
    ) {
      return `[${value.length} numbers omitted]`;
    }
    return value.map((item) => compactNumericArraysForExport(item, maxLength));
  }

  if (value !== null && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = compactNumericArraysForExport(v, maxLength);
    }
    return out;
  }

  return value;
}

export function buildProviderReport<T extends ProviderReportMediaItem>(
  provider: ProviderReportInput,
  orderedResults: T[],
  exportedAt: string = new Date().toISOString(),
) {
  // Strip any generated media data URLs and compact large numeric vectors for export
  const sanitizedResults = orderedResults.map(
    ({ mediaPreview, rawResponseRedacted, ...rest }) => ({
      ...rest,
      ...(rawResponseRedacted !== undefined
        ? { rawResponseRedacted: compactNumericArraysForExport(rawResponseRedacted) }
        : {}),
      mediaSummary: mediaPreview
        ? { mime: mediaPreview.mime, byteLength: mediaPreview.byteLength }
        : null,
    }),
  );

  return {
    exportedAt,
    provider: {
      slug: provider.slug,
      name: provider.name,
      base_url: provider.base_url,
    },
    results: sanitizedResults,
  };
}

export function buildCustomReport<T>(
  result: T,
  exportedAt: string = new Date().toISOString(),
) {
  if (
    result !== null &&
    typeof result === "object" &&
    "rawResponseRedacted" in result
  ) {
    const record = result as Record<string, unknown>;
    return {
      exportedAt,
      result: {
        ...record,
        rawResponseRedacted: compactNumericArraysForExport(
          record.rawResponseRedacted,
        ),
      },
    };
  }

  return {
    exportedAt,
    result,
  };
}

export function serializeReport(report: unknown): string {
  return JSON.stringify(report, null, 2);
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (
    typeof navigator !== "undefined" &&
    navigator.clipboard &&
    typeof navigator.clipboard.writeText === "function"
  ) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall back to execCommand below (e.g. non-secure context or denied permission)
    }
  }

  if (typeof document === "undefined") {
    return false;
  }

  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.left = "-9999px";
  textarea.style.top = "0";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);

  try {
    textarea.select();
    textarea.setSelectionRange(0, textarea.value.length);
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    textarea.remove();
  }
}

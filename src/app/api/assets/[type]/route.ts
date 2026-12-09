import "server-only";

import { checkSameOriginRequest } from "@/lib/security/origin-guard";
import { loadServerTestAsset } from "@/lib/supabase/assets";

const PRIVATE_NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store, no-cache, must-revalidate, max-age=0",
  "X-Content-Type-Options": "nosniff",
  "Accept-Ranges": "bytes",
};

interface AssetRouteContext {
  params: Promise<{ type: string }>;
}

function parseSingleByteRange(
  rangeHeader: string,
  totalLength: number,
): { start: number; end: number } | null {
  const match = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
  if (!match || totalLength <= 0) return null;

  const [, rawStart, rawEnd] = match;
  if (!rawStart && !rawEnd) return null;

  if (!rawStart && rawEnd) {
    const suffixLength = Number.parseInt(rawEnd, 10);
    if (Number.isNaN(suffixLength) || suffixLength <= 0) return null;
    const start = Math.max(0, totalLength - suffixLength);
    return { start, end: totalLength - 1 };
  }

  const start = Number.parseInt(rawStart, 10);
  const end = rawEnd ? Number.parseInt(rawEnd, 10) : totalLength - 1;
  if (
    Number.isNaN(start) ||
    Number.isNaN(end) ||
    start < 0 ||
    start >= totalLength ||
    end < start
  ) {
    return null;
  }

  return { start, end: Math.min(end, totalLength - 1) };
}

export async function GET(
  request: Request,
  context: AssetRouteContext,
): Promise<Response> {
  const originCheck = checkSameOriginRequest(request);
  if (!originCheck.allowed) {
    return Response.json(
      { error: "Cross-origin asset access is not allowed." },
      { status: 403, headers: PRIVATE_NO_STORE_HEADERS },
    );
  }

  const { type } = await context.params;
  if (type !== "image" && type !== "audio" && type !== "video") {
    return Response.json(
      { error: "Asset not available." },
      { status: 404, headers: PRIVATE_NO_STORE_HEADERS },
    );
  }

  try {
    const asset = await loadServerTestAsset(type);
    const totalLength = asset.bytes.byteLength;
    const rangeHeader = request.headers.get("range");

    if (rangeHeader) {
      const range = parseSingleByteRange(rangeHeader, totalLength);
      if (!range) {
        return new Response(null, {
          status: 416,
          headers: {
            ...PRIVATE_NO_STORE_HEADERS,
            "Content-Range": `bytes */${totalLength}`,
          },
        });
      }

      const slice = new Uint8Array(
        asset.bytes.subarray(range.start, range.end + 1),
      );
      return new Response(slice, {
        status: 206,
        headers: {
          ...PRIVATE_NO_STORE_HEADERS,
          "Content-Type": asset.mime,
          "Content-Length": String(slice.byteLength),
          "Content-Range": `bytes ${range.start}-${range.end}/${totalLength}`,
        },
      });
    }

    const bodyCopy = new Uint8Array(asset.bytes);
    return new Response(bodyCopy, {
      status: 200,
      headers: {
        ...PRIVATE_NO_STORE_HEADERS,
        "Content-Type": asset.mime,
        "Content-Length": String(bodyCopy.byteLength),
      },
    });
  } catch {
    return Response.json(
      { error: "Failed to load asset." },
      { status: 500, headers: PRIVATE_NO_STORE_HEADERS },
    );
  }
}

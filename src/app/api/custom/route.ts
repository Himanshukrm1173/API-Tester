import "server-only";

import { handleCustomPost } from "@/lib/custom/route-handler";

export const maxDuration = 20;

// Request URLs, query strings, headers, auth values, and bodies are never logged.
export async function POST(request: Request): Promise<Response> {
  return handleCustomPost(request);
}

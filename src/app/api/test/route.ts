import "server-only";

import {
  getServiceRoleRedactionSecrets,
  loadServerTestAsset,
} from "@/lib/supabase/assets";
import { handleTestPost } from "@/lib/test-engine/route-handler";

export const maxDuration = 25;

// Request bodies, headers, API keys, and service role keys are never logged.
export async function POST(request: Request): Promise<Response> {
  return handleTestPost(request, {
    loadAsset: loadServerTestAsset,
    extraSecrets: getServiceRoleRedactionSecrets(),
  });
}

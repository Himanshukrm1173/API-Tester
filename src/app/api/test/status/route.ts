import "server-only";

import { getServiceRoleRedactionSecrets } from "@/lib/supabase/assets";
import { handlePollStatusPost } from "@/lib/test-engine/status-route-handler";

export const maxDuration = 15;

// Request bodies, headers, API keys, and service role keys are never logged.
export async function POST(request: Request): Promise<Response> {
  return handlePollStatusPost(request, {
    extraSecrets: getServiceRoleRedactionSecrets(),
  });
}

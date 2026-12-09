import "server-only";

import { getServiceRoleRedactionSecrets } from "@/lib/supabase/assets";
import { handlePollStatusPost } from "@/lib/test-engine/status-route-handler";

// Request bodies, headers, API keys, and service role keys are never logged.
export async function POST(request: Request): Promise<Response> {
  return handlePollStatusPost(request, {
    extraSecrets: getServiceRoleRedactionSecrets(),
  });
}

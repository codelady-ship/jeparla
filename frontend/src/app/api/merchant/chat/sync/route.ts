import { forwardJson } from "@/lib/api/forward";
import { USING_MOCK } from "@/lib/api/mode";
import { readJson } from "@/lib/auth/server";

/** New messages and where the chat stands (#632). The sample data keeps nothing and only counts the version. */
export async function POST(request: Request) {
  if (!USING_MOCK) return forwardJson(request, "/merchant/chat/sync");
  const body = (await readJson(request)) as { baseVersion?: number } | null;
  return Response.json({ version: (body?.baseVersion ?? 0) + 1, stored: true });
}

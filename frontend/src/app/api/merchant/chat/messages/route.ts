import { forwardGet } from "@/lib/api/forward";
import { USING_MOCK } from "@/lib/api/mode";

/** Earlier messages of the own chat, before the message `before` (#632). */
export function GET(request: Request) {
  if (USING_MOCK) return Response.json({ messages: [], hasOlder: false });
  const before = Number(new URL(request.url).searchParams.get("before"));
  if (!Number.isSafeInteger(before) || before <= 0)
    return Response.json({ errors: { form: "invalid" } }, { status: 400 });
  return forwardGet(request, "/merchant/chat/messages", { before });
}

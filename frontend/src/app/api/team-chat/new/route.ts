import { answer, badRequest, EMPTY_CHAT, seqParam, teamCall } from "@/lib/team-chat/server";
import type { TeamChat } from "@/types/team-chat";

/** What came after the message `after`. */
export function GET(request: Request) {
  const after = seqParam(request, "after");
  if (after === null) return badRequest();
  return answer(() => teamCall<TeamChat>(request, "/new", { query: { after } }), EMPTY_CHAT);
}

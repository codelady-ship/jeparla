import { answer, badRequest, EMPTY_CHAT, seqParam, teamCall } from "@/lib/team-chat/server";
import type { TeamChat } from "@/types/team-chat";

/** Up to 50 messages before the message `before`. */
export function GET(request: Request) {
  const before = seqParam(request, "before");
  if (before === null) return badRequest();
  return answer(() => teamCall<TeamChat>(request, "/older", { query: { before } }), EMPTY_CHAT);
}

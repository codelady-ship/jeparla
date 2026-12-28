import { answer, EMPTY_CHAT, teamCall } from "@/lib/team-chat/server";
import type { TeamChat } from "@/types/team-chat";

/** The last day of the own conversation with the Jeparla team (#641). */
export const GET = (request: Request) =>
  answer(() => teamCall<TeamChat>(request, ""), EMPTY_CHAT);

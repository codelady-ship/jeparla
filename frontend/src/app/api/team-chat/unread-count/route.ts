import { answer, teamCall } from "@/lib/team-chat/server";

/** Answers of the team not seen yet. */
export const GET = (request: Request) =>
  answer(() => teamCall<{ unread: number }>(request, "/unread-count"), { unread: 0 });

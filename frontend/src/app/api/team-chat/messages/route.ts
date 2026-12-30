import { readJson } from "@/lib/auth/server";
import { answer, teamCall } from "@/lib/team-chat/server";
import type { TeamChat } from "@/types/team-chat";

/** Writes to the team; the backend checks the text and the limits. Nothing is pretended sent on the sample data. */
export async function POST(request: Request) {
  const body = (await readJson(request)) ?? {};
  return answer(() => teamCall<TeamChat>(request, "/messages", { method: "POST", body }), null);
}

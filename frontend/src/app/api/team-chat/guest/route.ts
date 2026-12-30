import { readJson } from "@/lib/auth/server";
import { answer, keepGuestKey, teamCall } from "@/lib/team-chat/server";
import type { TeamChat } from "@/types/team-chat";

/** A guest's first message. The key of the conversation goes into an HttpOnly cookie and not to the page. */
export async function POST(request: Request) {
  const body = (await readJson(request)) ?? {};
  return answer(async () => {
    const started = await teamCall<{ key: string; chat: TeamChat }>(request, "/guest", {
      method: "POST",
      body,
    });
    await keepGuestKey(started.key);
    return started.chat;
  }, null);
}

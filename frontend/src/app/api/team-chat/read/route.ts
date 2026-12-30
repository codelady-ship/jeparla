import { readJson } from "@/lib/auth/server";
import { answer, teamCall } from "@/lib/team-chat/server";

/** Everything up to `seq` was seen. */
export async function POST(request: Request) {
  const body = (await readJson(request)) ?? {};
  return answer(() => teamCall<object | null>(request, "/read", { method: "POST", body }), {});
}

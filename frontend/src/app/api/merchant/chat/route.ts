import { forwardGet } from "@/lib/api/forward";
import { USING_MOCK } from "@/lib/api/mode";

/** The seller's own chat on the server (#632): the last day and where it stopped. */
export const GET = (request: Request) =>
  USING_MOCK
    ? Response.json({ version: 0, state: null, messages: [], hasOlder: false })
    : forwardGet(request, "/merchant/chat");

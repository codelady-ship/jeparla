import { forwardJson } from "@/lib/api/forward";

/** New prices of up to 100 own products under a price rule, computed and not saved (#360). */
export const POST = (request: Request) =>
  forwardJson(request, "/merchant/pricing/preview", { timeoutMs: 30_000 });

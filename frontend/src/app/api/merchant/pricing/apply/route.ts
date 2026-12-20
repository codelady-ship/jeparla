import { forwardJson } from "@/lib/api/forward";

/** Saves the price rule on up to 100 own products, each on its own (#360). */
export const POST = (request: Request) =>
  forwardJson(request, "/merchant/pricing/apply", { timeoutMs: 30_000 });

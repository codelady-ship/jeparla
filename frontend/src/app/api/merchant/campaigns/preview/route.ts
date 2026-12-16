import { forwardJson } from "@/lib/api/forward";

/** The price of every day of a campaign, computed and not saved; at most 10 000 prices (#384). */
export const POST = (request: Request) =>
  forwardJson(request, "/merchant/campaigns/preview", { timeoutMs: 30_000 });

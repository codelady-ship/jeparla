import { forwardJson } from "@/lib/api/forward";

/** Starts or plans a discount campaign of the own store (#360). */
export const POST = (request: Request) =>
  forwardJson(request, "/merchant/campaigns", { status: 201, timeoutMs: 30_000 });

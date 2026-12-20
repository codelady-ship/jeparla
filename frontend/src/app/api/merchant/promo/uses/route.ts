import { forwardJson } from "@/lib/api/forward";

/** POST /api/v1/merchant/promo/uses (#399): enter a customer's code. */
export const POST = (request: Request) => forwardJson(request, "/merchant/promo/uses");

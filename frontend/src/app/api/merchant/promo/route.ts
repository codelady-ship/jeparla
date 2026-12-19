import { forwardJson } from "@/lib/api/forward";

/** PUT /api/v1/merchant/promo (#399): the own store's discount and on/off. */
export const PUT = (request: Request) => forwardJson(request, "/merchant/promo", { method: "PUT" });

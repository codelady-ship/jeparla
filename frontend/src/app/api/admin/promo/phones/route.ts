import { forwardJson } from "@/lib/api/forward";

/** POST /api/v1/admin/promo/phones/release (#696): the number may have a promo code again. */
export const POST = (request: Request) => forwardJson(request, "/admin/promo/phones/release");

import { forwardJson } from "@/lib/api/forward";

/** POST /api/v1/merchant/crm/sales (#362): write down a sale or an order. */
export const POST = (request: Request) => forwardJson(request, "/merchant/crm/sales");

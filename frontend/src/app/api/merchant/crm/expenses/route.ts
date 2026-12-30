import { forwardJson } from "@/lib/api/forward";

/** POST /api/v1/merchant/crm/expenses (#362): write down an expense. */
export const POST = (request: Request) => forwardJson(request, "/merchant/crm/expenses");

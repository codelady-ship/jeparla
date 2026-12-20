import { forwardJson } from "@/lib/api/forward";

/** POST /api/v1/promo (#399): the customer's code; roles and limits are the backend's. */
export const POST = (request: Request) => forwardJson(request, "/promo");

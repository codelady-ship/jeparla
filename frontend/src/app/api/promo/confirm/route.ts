import { forwardJson } from "@/lib/api/forward";

/** POST /api/v1/promo/confirm (#399): "I used my code" in one store. */
export const POST = (request: Request) => forwardJson(request, "/promo/confirm");

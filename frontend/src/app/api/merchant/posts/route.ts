import { forwardJson } from "@/lib/api/forward";

/**
 * POST /api/v1/merchant/store/posts (#349): publishes uploaded files as one post of the
 * signed-in seller's store. The backend checks every stored file (type, size, duration,
 * photo count) and the ownership; its refusal comes back in the page language.
 */
export const POST = (request: Request) => forwardJson(request, "/merchant/store/posts");

import { forwardJson } from "@/lib/api/forward";

/**
 * POST /api/v1/merchant/store/posts/uploads (#349): a short-lived presigned URL for one photo
 * or the video of a store post. The browser sends the file straight to private storage; the
 * API checks type, size and the store's limits here and the stored file itself on publish.
 */
export const POST = (request: Request) => forwardJson(request, "/merchant/store/posts/uploads");

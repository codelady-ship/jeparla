import { forwardGet } from "@/lib/api/forward";

/** The declaration a seller confirms before a document is sent, in the page's language (#535). */
export const GET = (request: Request) => forwardGet(request, "/merchant/documents/declaration");

import { forwardJson } from "@/lib/api/forward";

/** The seller's answer about videos on Jeparla's pages (#611): TOLD or DECLINED, kept with the store. */
export const PUT = (request: Request) =>
  forwardJson(request, "/merchant/store/video-sharing", { method: "PUT" });

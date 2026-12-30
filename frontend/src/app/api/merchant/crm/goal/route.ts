import { forwardJson } from "@/lib/api/forward";

/** PUT /api/v1/merchant/crm/goal (#362): the sales goal of a month. */
export const PUT = (request: Request) =>
  forwardJson(request, "/merchant/crm/goal", { method: "PUT" });

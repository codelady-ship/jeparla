import { forwardJson } from "@/lib/api/forward";

/** POST /api/v1/admin/promo/influencers (#399): a new influencer code. */
export const POST = (request: Request) =>
  forwardJson(request, "/admin/promo/influencers", { status: 201 });

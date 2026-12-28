import { USING_MOCK } from "@/lib/api";
import { forwardJson } from "@/lib/api/forward";
import { importSchema, mockUser, readBody } from "@/lib/api/shopping-routes";

/**
 * Merges this browser's favourites, with the price each had when it was saved, into the
 * signed-in buyer's account and answers with the merged list (#112, POST
 * /api/v1/favorites/import). The backend validates the body and keeps the first saved price.
 * The sample data keeps no account list: it answers null, so a demo buyer's browser list stays
 * as it is (and no 503 shows up in the console).
 */
export async function POST(request: Request) {
  if (!USING_MOCK) return forwardJson(request, "/favorites/import");
  const user = await mockUser();
  if (user instanceof Response) return user;
  const body = await readBody(request, importSchema);
  return body instanceof Response ? body : Response.json(null);
}

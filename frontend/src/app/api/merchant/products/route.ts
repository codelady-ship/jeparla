import { USING_MOCK } from "@/lib/api";
import { merchantApi } from "@/lib/api/merchant";
import { fieldErrors } from "@/lib/auth/schemas";
import { readJson, requestLocale } from "@/lib/auth/server";
import { isStoreChecking } from "@/lib/merchant/intake";
import { saveProblem, saveProduct } from "@/lib/merchant/save";
import { productSubmit } from "@/lib/merchant/schemas";
import { merchantOr401 } from "@/lib/merchant/server";

/**
 * POST /api/v1/merchant/products for the product form (create, photos, optional review).
 * With the sample data it only validates and answers like the backend; nothing is stored.
 */
export async function POST(request: Request) {
  const session = await merchantOr401();
  if (session instanceof Response) return session;
  const parsed = productSubmit.safeParse(await readJson(request));
  if (!parsed.success) return Response.json({ errors: fieldErrors(parsed.error) }, { status: 400 });
  const { intent, product, idempotencyKey, retry } = parsed.data;
  if (!USING_MOCK) {
    try {
      const saved = await saveProduct(intent, product, null, requestLocale(request), {
        idempotencyKey,
        retry,
      });
      return Response.json(saved, { status: 201 });
    } catch (e) {
      return saveProblem(e);
    }
  }
  if (intent === "REVIEW") {
    const store = await merchantApi(session).store();
    if (store.sellerStatus === "REJECTED")
      return Response.json({ errors: { form: "sellerNotApproved" } }, { status: 403 });
    // Bijouterie needs no documents (#128).
    if (product.docs.length === 0 && product.materialKind !== "FASHION")
      return Response.json({ errors: { form: "docsRequired" } }, { status: 400 });
    // The store is being checked: the product waits as a private draft (V79).
    if (isStoreChecking(store))
      return Response.json({ id: 9100, status: "DRAFT", reviewRequested: true }, { status: 201 });
  }
  const status = intent === "REVIEW" ? "IN_REVIEW" : "DRAFT";
  return Response.json({ id: 9100, status }, { status: 201 });
}

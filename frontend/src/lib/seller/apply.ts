import { api } from "@/lib/api";
import { ApiError, type apiFetch } from "@/lib/api/http";
import { problemResponse } from "@/lib/api/problem";
import { uploadSignupPhotos } from "./photos";
import { normalizePhone, type SellerApplication } from "./schemas";

type Call = <T>(path: string, options?: Parameters<typeof apiFetch>[1]) => Promise<T>;

/** What the API really kept; the wizard shows exactly this and lets the seller send the rest again. */
export type ApplyResult = {
  storeSaved: boolean;
  /** False when a first product was sent and is not saved, and when none was sent. */
  productSaved: boolean;
  productId?: number;
  photosSaved: number;
  /** Why the store or the product was not saved, by wizard field; `form` is the general reason. */
  errors?: Record<string, string>;
};

/** Backend request field (as problemResponse writes it) to the wizard field that holds it. */
const FIELDS: Record<string, string> = {
  name: "storeName",
  "name.az": "productName",
  categoryId: "category",
  "variants.0.finenessId": "fineness",
  "variants.0.weightGrams": "weight",
  "variants.0.price": "price",
};

async function reasons(e: unknown): Promise<Record<string, string>> {
  const { errors } = (await problemResponse(e).json()) as { errors: Record<string, string> };
  return Object.fromEntries(Object.entries(errors).map(([k, v]) => [FIELDS[k] ?? k, v]));
}

async function createStore(call: Call, store: SellerApplication["store"]): Promise<void> {
  try {
    await call("/merchant/stores", {
      method: "POST",
      headers: { "Idempotency-Key": crypto.randomUUID() },
      timeoutMs: 15_000,
      body: {
        name: store.storeName,
        whatsapp: normalizePhone(store.whatsapp) ?? store.whatsapp,
        city: store.city,
        address: store.address,
        social: store.social,
        legalType: store.legalType,
        // Optional for a bijouterie-only store (#317): empty is sent as none.
        taxId: store.taxId || null,
        // The wizard question (#128): precious, bijouterie or both.
        sellerKind: store.sellerKind,
        // Required by the schema, so always true here (#107).
        codeAccepted: store.codeAccepted,
      },
    });
  } catch (e) {
    // One store per account. After a lost answer, or on a second try, the store may be there.
    const maybeSaved =
      e instanceof ApiError &&
      (e.status === 0 || e.status >= 500 || e.code === "merchant.store_exists");
    if (!maybeSaved) throw e;
    try {
      await call("/merchant/store");
    } catch {
      throw e;
    }
  }
}

async function createProduct(
  call: Call,
  product: NonNullable<SellerApplication["product"]>,
  key: string,
): Promise<number> {
  const [categories, finenesses] = await Promise.all([api.listCategories(), api.listFinenesses()]);
  const category = categories.find((c) => c.slug === product.category);
  const fineness = finenesses.find((f) => String(f.id) === product.fineness);
  if (!category || !fineness)
    throw new ApiError(400, "POST /merchant/products", null, null, [
      ...(category ? [] : [{ field: "categoryId", message: "required" }]),
      ...(fineness ? [] : [{ field: "variants[0].finenessId", message: "required" }]),
    ]);
  const created = await call<{ id: number }>("/merchant/products", {
    method: "POST",
    headers: { "Idempotency-Key": key },
    timeoutMs: 15_000,
    body: {
      materialKind: "PRECIOUS",
      categoryId: category.id,
      name: { az: product.productName },
      metal: fineness.metal,
      variants: [
        {
          finenessId: fineness.id,
          weightGrams: product.weight,
          price: product.price,
          pricingMode: "FIXED",
          stockStatus: "IN_STOCK",
        },
      ],
    },
  });
  return created.id;
}

/**
 * Steps 2 and 4 of the /sell wizard for a seller who has an account: the store application, the
 * optional first product (a DRAFT) and the photos (#317). Each part answers for itself (#533): a
 * refused product leaves the store saved, and nothing is reported as saved that is not. Safe to
 * call again with the same `productKey`: a store that exists is kept and the product is not doubled.
 */
export async function applyWithStore(
  call: Call,
  { store, product, photos, productKey }: SellerApplication,
): Promise<ApplyResult> {
  try {
    await createStore(call, store);
  } catch (e) {
    console.error("Seller wizard: store not saved", e);
    return { storeSaved: false, productSaved: false, photosSaved: 0, errors: await reasons(e) };
  }
  let productId: number | undefined;
  // The wizard's first product is a precious one; a bijouterie store adds it in the cabinet.
  if (product && store.sellerKind !== "FASHION") {
    try {
      productId = await createProduct(call, product, productKey ?? crypto.randomUUID());
    } catch (e) {
      console.error("Seller wizard: first product not saved", e);
      // The photos wait in the wizard for the product: they are not sent without it.
      return { storeSaved: true, productSaved: false, photosSaved: 0, errors: await reasons(e) };
    }
  }
  const photosSaved = photos.length
    ? await uploadSignupPhotos(call, photos, productId ?? null, product?.productName ?? "")
    : 0;
  return { storeSaved: true, productSaved: productId !== undefined, productId, photosSaved };
}

/** The sample data stores nothing and answers as if everything was kept. */
export const demoApplyResult = ({ product, photos }: SellerApplication): ApplyResult => ({
  storeSaved: true,
  productSaved: product !== null,
  photosSaved: photos.length,
});

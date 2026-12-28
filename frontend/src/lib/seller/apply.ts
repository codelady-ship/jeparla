import { ApiError, type apiFetch } from "@/lib/api/http";
import { problemResponse } from "@/lib/api/problem";
import { normalizePhone, type SellerApplication } from "./schemas";

type Call = <T>(path: string, options?: Parameters<typeof apiFetch>[1]) => Promise<T>;

/** What the API really kept; the wizard shows exactly this and lets the seller send the store again. */
export type ApplyResult = {
  storeSaved: boolean;
  /** Why the store was not saved, by wizard field; `form` is the general reason. */
  errors?: Record<string, string>;
};

/** Backend request field (as problemResponse writes it) to the wizard field that holds it. */
const FIELDS: Record<string, string> = { name: "storeName" };

async function reasons(e: unknown): Promise<Record<string, string>> {
  const { errors } = (await problemResponse(e).json()) as { errors: Record<string, string> };
  return Object.fromEntries(Object.entries(errors).map(([k, v]) => [FIELDS[k] ?? k, v]));
}

async function createStore(
  call: Call,
  { store, sampleToken }: Pick<SellerApplication, "store" | "sampleToken">,
): Promise<void> {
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
        legalType: store.legalType,
        // Optional for a bijouterie-only store (#317): empty is sent as none.
        taxId: store.taxId || null,
        // The wizard question (#128): precious, bijouterie or both.
        sellerKind: store.sellerKind,
        // Required by the schema, so always true here (#107).
        codeAccepted: store.codeAccepted,
        ...(sampleToken && { sampleToken }),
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

/**
 * Step 2 of the /sell wizard for a seller who has an account: the store application. Nothing is
 * reported as saved that is not (#533), and a second try keeps a store that exists.
 */
export async function applyWithStore(
  call: Call,
  application: SellerApplication,
): Promise<ApplyResult> {
  try {
    await createStore(call, application);
    return { storeSaved: true };
  } catch (e) {
    console.error("Seller wizard: store not saved", e);
    return { storeSaved: false, errors: await reasons(e) };
  }
}

/** The sample data stores nothing and answers as if the store was kept. */
export const DEMO_APPLY_RESULT: ApplyResult = { storeSaved: true };

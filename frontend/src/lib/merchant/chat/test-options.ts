import { CATEGORIES, FINENESSES } from "@/lib/api/mock/fixtures";
import { FASHION_MATERIALS } from "@/types/merchant";
import messages from "../../../../messages/az.json";
import type { ChatOptions } from "./understand";

const parents = new Set(CATEGORIES.map((c) => c.parentId));

/** Test only: what /merchant/chat passes for a store of precious metals, in Azerbaijani. */
export const TEST_OPTIONS: ChatOptions = {
  sellerKind: "PRECIOUS",
  categories: CATEGORIES.filter((c) => !parents.has(c.id)).map((c) => ({
    value: c.slug,
    label: c.name.az,
  })),
  finenesses: FINENESSES.map((f) => ({
    value: String(f.id),
    label: f.label,
    metal: f.metal,
    fineness: f.value,
  })),
  materials: FASHION_MATERIALS.map((m) => ({ value: m, label: messages.Product.material[m] })),
};

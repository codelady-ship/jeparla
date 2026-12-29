import type { ProductInput, SellerKind } from "@/types/merchant";
import {
  filledFields,
  readProductText,
  surelyFashion,
  type Autofill,
  type AutofillCategory,
  type AutofillField,
  type AutofillFineness,
} from "./autofill";
import { draftImageFormId } from "./backend";
import type { MerchantDraft } from "./bulk";

/**
 * Whether the backend will refuse this photo as a product photo (`PhotoQuality`: longer side under 600 or shorter
 * under 300 px). Photos taken out of a PDF are often this small; the seller hears it before filling the form (#427).
 */
export const draftPhotoTooSmall = ({ width, height }: Pick<MerchantDraft, "width" | "height">) =>
  Math.max(width, height) < 600 || Math.min(width, height) < 300;

import { EMPTY_INPUT } from "./draft";

/** What the form offers: a suggestion outside these is dropped. */
export type DraftOptions = {
  categories: AutofillCategory[];
  finenesses: AutofillFineness[];
  /** What the store sells: bijouterie has a material, a precious piece a metal and a fineness. */
  sellerKind?: SellerKind;
};

/**
 * What a draft suggests: the backend's name, price and weight, completed from the PDF page text
 * (category, metal or material, fineness, description; and name, price, weight when the backend had none).
 */
export function draftSuggestions(draft: MerchantDraft, options?: DraftOptions): Autofill {
  const read: Autofill | null =
    draft.pageText && options ? readProductText(draft.pageText, options) : null;
  const kind = options?.sellerKind ?? "PRECIOUS";
  const material = read?.material ?? null;
  return {
    name: draft.suggestedName ?? read?.name ?? null,
    category: read?.category ?? null,
    metal: kind === "FASHION" ? null : (read?.metal ?? null),
    material:
      kind === "FASHION" || (kind === "MIXED" && material && surelyFashion(material))
        ? material
        : null,
    fineness: kind === "FASHION" ? null : (read?.fineness ?? null),
    weight: draft.suggestedWeight ?? read?.weight ?? null,
    price: draft.suggestedPrice ?? read?.price ?? null,
    description: read?.description ?? null,
  };
}

/** The fields a draft fills, in form order (for the note above the form). */
export const draftFilledFields = (draft: MerchantDraft, options?: DraftOptions): AutofillField[] =>
  filledFields(draftSuggestions(draft, options));

/**
 * The product form's start from a photo or catalog PDF draft (#109): the draft photo as the
 * first photo and the page's suggestions in their fields. Nothing is published: the seller
 * checks every field and the photo is attached only on save.
 */
export function draftInput(draft: MerchantDraft, options?: DraftOptions): ProductInput {
  const [first] = EMPTY_INPUT.variants;
  const s = draftSuggestions(draft, options);
  return {
    ...EMPTY_INPUT,
    images: [
      {
        id: draftImageFormId(draft.id),
        url: draft.imageUrl,
        name: `draft-${draft.id}`,
      },
    ],
    name: s.name?.slice(0, 120) ?? "",
    category: s.category ?? "",
    description: s.description ?? "",
    metal: s.metal ?? "",
    fineness: s.fineness ?? "",
    // A MIXED store chooses the kind per product: a page that names only steel or titanium is bijouterie.
    ...(s.material && {
      material: s.material,
      materialKind: "FASHION" as const,
      pricingMode: "FIXED" as const,
    }),
    variants: [
      {
        ...first,
        weightGrams: s.weight ?? "",
        price: s.price ?? "",
      },
    ],
  };
}

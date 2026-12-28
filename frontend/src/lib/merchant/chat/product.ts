import { draftImageFormId } from "@/lib/merchant/backend";
import type { MerchantDraft, TextDraft } from "@/lib/merchant/bulk";
import { EMPTY_INPUT } from "@/lib/merchant/draft";
import type { MerchantProductRow, MerchantStore, ProductInput } from "@/types/merchant";
import type { CatalogNews, ChatItem, ChatPhoto, RestoredDraft } from "./machine";
import type { ChatOptions, ChatValues } from "./understand";

const categoryOf = (v: ChatValues, options: ChatOptions) =>
  options.categories.find((c) => c.value === v.category);
const finenessOf = (v: ChatValues, options: ChatOptions) =>
  options.finenesses.find((f) => f.value === v.fineness);

/**
 * A finished piece as the product form would send it. `notPrecious` is the seller's own tick for bijouterie.
 */
export function toProductInput(
  item: ChatItem,
  photos: Record<string, ChatPhoto>,
  notPrecious: boolean,
  options: ChatOptions,
): ProductInput {
  const v = item.values;
  const fashion = (options.sellerKind === "MIXED" ? v.kind : options.sellerKind) === "FASHION";
  const [variant] = EMPTY_INPUT.variants;
  return {
    ...EMPTY_INPUT,
    images: item.photos.map((key) => {
      const { draftId, imageId } = photos[key];
      const id = imageId ? `img${imageId}` : draftImageFormId(draftId!);
      return { id, url: id, name: id };
    }),
    name: v.name.trim(),
    category: v.category,
    audience: categoryOf(v, options)?.audience ?? "UNISEX",
    description: v.description,
    materialKind: fashion ? "FASHION" : "PRECIOUS",
    metal: fashion ? "" : v.metal,
    fineness: fashion ? "" : v.fineness,
    ...(fashion && { material: v.material, notPreciousConfirmed: notPrecious }),
    variants: [{ ...variant, size: v.size, weightGrams: v.weight, price: v.price }],
  };
}

/**
 * The values as text for the photo's private draft: name first, the rest on one line. The chat on another phone and the
 * product form read it back; "" while there is nothing worth keeping.
 */
export function toDraftText(v: ChatValues, options: ChatOptions): string {
  if (!v.name && !v.weight && !v.price && !v.metal && !v.material) return "";
  const fineness = finenessOf(v, options)?.fineness;
  const metal = {
    GOLD: "Qızıl",
    SILVER: "Gümüş",
    PLATINUM: "Platin",
    PALLADIUM: "Palladium",
    "": "",
  };
  const material = options.materials.find((m) => m.value === v.material);
  // "Material:" because a pearl or an agate by itself may be the stone of a gold piece (#640).
  const materialLine = material && `Material: ${material.label}`;
  const rest = [
    categoryOf(v, options)?.label,
    [metal[v.metal], fineness].filter(Boolean).join(" "),
    materialLine,
    v.weight && `Çəki: ${v.weight} q`,
    v.price && `Qiymət: ${v.price} AZN`,
    v.size && `Ölçü: ${v.size}`,
  ].filter(Boolean);
  // Without a price or a weight on it the category would read like a name; what it is made of does not (#619).
  const made = v.metal
    ? `Metal: ${[metal[v.metal], fineness].filter(Boolean).join(" ")}`
    : materialLine;
  return [v.name, v.weight || v.price ? rest.join(", ") : made, v.description]
    .filter(Boolean)
    .join("\n");
}

/** Unfinished pieces of an earlier visit, oldest first; PDF pages stay on the photo import page. */
export const restorable = (drafts: (MerchantDraft | TextDraft)[]): RestoredDraft[] =>
  drafts
    .filter((d) => d.source !== "PDF")
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id - b.id)
    .map((d) => ({
      key: `d${d.id}`,
      draftId: d.id,
      text: d.pageText || null,
      name: d.suggestedName,
      ...(d.source === "TEXT" && { noPhoto: true }),
    }));

/** What to tell about products already sent; null when none was. "ready" only after an admin approved them. */
export function catalogNews(
  store: Pick<MerchantStore, "status">,
  rows: MerchantProductRow[],
): CatalogNews | null {
  const count = (test: (r: MerchantProductRow) => boolean) => rows.filter(test).length;
  const approved =
    store.status === "APPROVED" || store.status === undefined
      ? count((r) => r.status === "APPROVED")
      : 0;
  const waiting = count(
    (r) => r.status === "IN_REVIEW" || (r.status === "DRAFT" && Boolean(r.reviewRequestedAt)),
  );
  const returned = count((r) => r.status === "RETURNED");
  const counts = { approved, waiting, returned };
  if (store.status === "REJECTED") return { state: "rejected", ...counts };
  if (returned > 0) return { state: "returned", ...counts };
  if (waiting > 0) return { state: approved > 0 ? "partly" : "waiting", ...counts };
  return approved > 0 ? { state: "ready", ...counts } : null;
}

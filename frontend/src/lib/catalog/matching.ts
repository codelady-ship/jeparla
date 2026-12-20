import { suggestAudience } from "@/lib/merchant/audience";
import type { Category, ProductSummary } from "@/types/api";

/**
 * Pieces of other stores for a product page (#405). Jewelry is never "the same product" in two
 * stores, so these are similar pieces and pieces that may go together, from listed products only.
 */
type Piece = Pick<
  ProductSummary,
  | "id"
  | "categoryId"
  | "store"
  | "materialKind"
  | "material"
  | "metal"
  | "fineness"
  | "hasStones"
  | "stockStatus"
> & { priceFrom: { amount: string } };

/** Order only, never shown or stored, so a plain number is enough here. */
const price = (p: Piece) => Number(p.priceFrom.amount);

/** 1 for the same price, 0 for twice as much or half and beyond. */
const closeness = (a: Piece, b: Piece) => {
  const [low, high] = [price(a), price(b)].sort((x, y) => x - y);
  return high > 0 ? Math.max(0, 2 * (low / high) - 1) : 0;
};

/** Of another store and not out of stock. */
const offered = (p: Piece, piece: Piece) =>
  p.store.id !== piece.store.id && p.stockStatus !== "OUT_OF_STOCK";

const sameMaterial = (a: Piece, b: Piece) =>
  a.materialKind === b.materialKind &&
  (a.materialKind === "FASHION" ? a.material === b.material : a.metal === b.metal);

const score = (a: Piece, b: Piece) =>
  Number(a.fineness === b.fineness) * 2 + Number(a.hasStones === b.hasStones) * 2 + closeness(a, b);

function ranked<T extends Piece>(piece: Piece, found: T[]): T[] {
  return found
    .map((p) => ({ p, s: score(piece, p) }))
    .sort((a, b) => b.s - a.s || a.p.id - b.p.id)
    .map(({ p }) => p);
}

/** Similar pieces in other stores: same category and metal, at half to twice the price. */
export function inOtherStores<T extends Piece>(piece: Piece, all: T[], limit: number): T[] {
  return ranked(
    piece,
    all.filter(
      (p) =>
        offered(p, piece) &&
        p.categoryId === piece.categoryId &&
        sameMaterial(p, piece) &&
        closeness(p, piece) > 0,
    ),
  ).slice(0, limit);
}

/**
 * Pieces of other stores that may go with this one: the same metal, another kind of piece
 * (earrings for a ring). One of each kind first, so the row is a set and not four chains.
 * Men's and children's pieces are left out of other pages: a child's earrings are no set with a ring.
 */
export function goesWith<T extends Piece>(
  piece: Piece,
  all: T[],
  categories: Pick<Category, "id" | "parentId" | "slug">[],
  limit: number,
): T[] {
  const root = (id: number) => categories.find((c) => c.id === id)?.parentId ?? id;
  const own = root(piece.categoryId);
  const audience = suggestAudience(piece.categoryId, categories);
  const rows = new Map<number, number>();
  return ranked(
    piece,
    all.filter(
      (p) =>
        offered(p, piece) &&
        root(p.categoryId) !== own &&
        suggestAudience(p.categoryId, categories) === audience &&
        sameMaterial(p, piece),
    ),
  )
    .map((p) => {
      const kind = root(p.categoryId);
      const row = rows.get(kind) ?? 0;
      rows.set(kind, row + 1);
      return { p, row };
    })
    .sort((a, b) => a.row - b.row)
    .slice(0, limit)
    .map(({ p }) => p);
}

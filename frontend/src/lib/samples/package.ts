import type { SampleProblem } from "@/types/sample";

/**
 * A package of sample stores (#646) read in the admin's browser: `stores.csv`, `products.csv` and the photos and
 * videos they name. Only the cells and the files' SHA-256 go to the server first; it answers which it does not have.
 */

/** RFC 4180: quoted cells may hold commas, line breaks and doubled quotes. */
export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const src = text.replace(/^\uFEFF/, "");
  const endCell = () => {
    row.push(cell);
    cell = "";
  };
  const endRow = () => {
    endCell();
    if (row.some((c) => c !== "")) rows.push(row);
    row = [];
  };
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (src[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = false;
    } else if (c === '"' && cell === "") quoted = true;
    else if (c === ",") endCell();
    else if (c === "\n") endRow();
    else if (c !== "\r" || src[i + 1] !== "\n") cell += c;
  }
  endRow();
  const [head = [], ...body] = rows;
  return body.map((cells) =>
    Object.fromEntries(head.map((name, i) => [name.trim(), (cells[i] ?? "").trim()])),
  );
}

export type PackageProduct = Record<
  | "ref"
  | "nameAz"
  | "nameEn"
  | "nameRu"
  | "descriptionAz"
  | "descriptionEn"
  | "descriptionRu"
  | "category"
  | "metal"
  | "material"
  | "fineness"
  | "weightGrams"
  | "size"
  | "price"
  | "postUrl"
  | "postDate",
  string
> & {
  images: { sha256: string; aiGenerated: boolean }[];
  video: { sha256: string; aiGenerated: boolean } | null;
};

export type PackageStore = Record<
  | "slug"
  | "name"
  | "instagram"
  | "whatsapp"
  | "city"
  | "address"
  | "kind"
  | "descriptionAz"
  | "descriptionEn"
  | "descriptionRu"
  | "openingHours",
  string
> & {
  products: PackageProduct[];
  /** Numbers of the products that wait for a photo: the server keeps them off the page, for the store itself (#735). */
  waiting: string[];
};

export type SamplePackage = {
  stores: PackageStore[];
  /** The photos and videos by SHA-256. */
  files: Map<string, File>;
  /** Stores that cannot be sent: a file they name is not in the folder. */
  broken: { slug: string; name: string; errors: SampleProblem[] }[];
};

export type PackageError = "noFiles" | "noStores" | "unknownStore";

/** `photo_status` of a product that has no accepted photo: its values are sent, its files are not. */
const NO_PHOTO_YET = "sekil gozleyir";

const list = (cell: string | undefined) =>
  (cell ?? "")
    .split("|")
    .map((s) => s.trim())
    .filter(Boolean);

const hex = (bytes: ArrayBuffer) =>
  Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("");

export const sha256Of = async (file: Blob) =>
  hex(await crypto.subtle.digest("SHA-256", await file.arrayBuffer()));

const pathOf = (f: File) => (f.webkitRelativePath || f.name).replaceAll("\\", "/");

/** `old_price_azn` is left out on purpose: a crossed-out price on Jeparla comes from a real campaign only. */
export async function readPackage(files: File[]): Promise<SamplePackage | { error: PackageError }> {
  const find = (name: string) =>
    files
      .filter((f) => pathOf(f).split("/").pop() === name)
      .sort((a, b) => pathOf(a).length - pathOf(b).length)[0];
  const storesFile = find("stores.csv");
  const productsFile = find("products.csv");
  if (!storesFile || !productsFile) return { error: "noFiles" };
  const root = pathOf(storesFile).slice(0, -"stores.csv".length);
  const byPath = new Map(files.map((f) => [pathOf(f), f]));

  const [storeRows, productRows] = await Promise.all(
    [storesFile, productsFile].map(async (f) => parseCsv(await f.text())),
  );
  if (storeRows.length === 0) return { error: "noStores" };
  const slugs = new Set(storeRows.map((r) => r.slug));
  if (productRows.some((r) => !slugs.has(r.store_slug))) return { error: "unknownStore" };

  const named = new Map<string, File>();
  /** The SHA-256 of a file of the folder; null when it is not there. */
  const take = async (path: string) => {
    const file = byPath.get(root + path);
    if (!file) return null;
    const sha256 = await sha256Of(file);
    named.set(sha256, file);
    return sha256;
  };
  const stores: PackageStore[] = [];
  const broken: SamplePackage["broken"] = [];
  for (const s of storeRows) {
    const errors: SampleProblem[] = [];
    const products: PackageProduct[] = [];
    const waiting: string[] = [];
    for (const p of productRows.filter((r) => r.store_slug === s.slug)) {
      const waits = p.photo_status === NO_PHOTO_YET;
      if (waits && p.no) waiting.push(p.no);
      const ai = list(p.ai_generated);
      const images: PackageProduct["images"] = [];
      for (const [i, path] of (waits ? [] : list(p.images)).entries()) {
        const sha256 = await take(path);
        if (!sha256) {
          errors.push({ ref: p.no ?? null, field: "images", code: "missing" });
          continue;
        }
        // A photo without its own mark counts as made by AI: the store must not get it as its own.
        images.push({ sha256, aiGenerated: ai[i]?.toLowerCase() !== "false" });
      }
      const clip = p.video && !waits ? await take(p.video) : null;
      if (p.video && !waits && !clip)
        errors.push({ ref: p.no ?? null, field: "video", code: "missing" });
      products.push({
        ref: p.no ?? "",
        nameAz: p.name_az ?? "",
        nameEn: p.name_en ?? "",
        nameRu: p.name_ru ?? "",
        descriptionAz: p.description_az ?? "",
        descriptionEn: p.description_en ?? "",
        descriptionRu: p.description_ru ?? "",
        category: p.category_slug ?? "",
        metal: p.metal ?? "",
        material: p.material ?? "",
        fineness: p.fineness ?? "",
        weightGrams: p.weight_g ?? "",
        size: p.size ?? "",
        price: p.price_azn ?? "",
        postUrl: p.post_url ?? "",
        postDate: p.post_date ?? "",
        images,
        // The clips are made of the product's photos: with an AI photo among them the clip is labelled as AI.
        video:
          clip === null ? null : { sha256: clip, aiGenerated: images.some((i) => i.aiGenerated) },
      });
    }
    if (errors.length > 0) {
      broken.push({ slug: s.slug ?? "", name: s.name ?? "", errors });
      continue;
    }
    stores.push({
      slug: s.slug ?? "",
      name: s.name ?? "",
      instagram: s.instagram ?? "",
      whatsapp: s.whatsapp ?? "",
      city: s.city ?? "",
      address: s.address ?? "",
      kind: s.kind ?? "",
      descriptionAz: s.description_az ?? "",
      descriptionEn: s.description_en ?? "",
      descriptionRu: s.description_ru ?? "",
      openingHours: s.opening_hours ?? "",
      products,
      waiting,
    });
  }
  return { stores, files: named, broken };
}

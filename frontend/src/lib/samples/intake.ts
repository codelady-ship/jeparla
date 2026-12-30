import { fold } from "@/lib/merchant/autofill";
import type { ChatOptions } from "@/lib/merchant/chat/understand";
import { sendJson } from "@/lib/merchant/client";
import type {
  AdminSampleStore,
  SampleImportResult,
  SampleMatch,
  SampleStoreCells,
} from "@/types/sample";
import {
  readCatalog,
  type Found,
  type FoundProduct,
  type IntakeNote,
  type PdfCatalog,
} from "./catalog-pdf";
import type { StoreFacts } from "./facts";
import {
  filled,
  kindOf,
  pathOf,
  readFolder,
  storeFolders,
  THOUSANDS,
  type FolderPart,
} from "./folder";
import { readPackage, sha256Of, type PackageProduct, type PackageStore } from "./package";
import { photoFile } from "./photo-file";
import { sendPhoto, sendVideo } from "./upload";

/**
 * One step from the admin's files to a page on the site (#646): what the files are is found out here, the store is
 * looked up, saved and opened. The admin is asked only when it cannot go on safely.
 */

const API = "/api/admin/sample-stores";
const PARALLEL = 3;
const MAX_PRODUCTS = 60;
const MAX_VIDEO_BYTES = 8 * 1024 * 1024;

/** A file to upload, or a photo of a PDF that is on the server already. */
export type Source = File | { key: string };
export type Files = Map<string, Source>;

/** One store of what was chosen, read but not saved. */
export type ReadStore = {
  facts: StoreFacts;
  products: FoundProduct[];
  notes: IntakeNote[];
  /** What to offer when the files do not name the store. */
  hint: string;
  /** A store of a strict package: it says itself which page it is. */
  strict?: PackageStore;
};

export class IntakeError extends Error {
  constructor(
    readonly code: string,
    readonly status = 0,
  ) {
    super(code);
  }
}

async function post<T>(path: string, body: unknown): Promise<T> {
  const answer = await sendJson<T>("POST", `${API}/${path}`, body);
  if (!answer.ok) throw new IntakeError(Object.values(answer.errors)[0] ?? "server", answer.status);
  return answer.data;
}

async function readPdf(file: File, options: ChatOptions, files: Files): Promise<Found> {
  const slot = await post<{ key: string; url: string; method?: string; headers?: HeadersInit }>(
    "intake/pdf/uploads",
    { contentType: "application/pdf", sizeBytes: file.size },
  );
  const put = await fetch(slot.url, {
    method: slot.method || "PUT",
    headers: slot.headers,
    body: file,
  }).catch(() => null);
  if (!put?.ok) throw new IntakeError("network");
  const pdf = await post<PdfCatalog>("intake/pdf", { key: slot.key });
  for (const page of pdf.pages)
    for (const p of page.photos)
      if (p.key && !files.has(p.sha256)) files.set(p.sha256, { key: p.key });
  return readCatalog(pdf, options);
}

/** Stores one after another, each with a name for the progress line. */
export async function planFiles(all: File[]): Promise<{
  parts: (FolderPart | ReadStore)[];
  files: Files;
  broken: { name: string; problem: string }[];
}> {
  if (!all.some((f) => pathOf(f).split("/").pop() === "stores.csv"))
    return { parts: storeFolders(all), files: new Map(), broken: [] };
  const pack = await readPackage(all);
  if ("error" in pack) throw new IntakeError(`package.${pack.error}`);
  return {
    parts: pack.stores.map((s) => ({
      facts: s,
      products: s.products,
      notes: s.waiting.map((ref) => ({ code: "waits" as const, what: ref })),
      hint: s.name,
      strict: s,
    })),
    files: pack.files,
    broken: pack.broken.map((b) => ({
      name: b.name || b.slug,
      problem: b.errors.map((e) => `${e.ref ?? ""} ${e.field}`.trim()).join(", "),
    })),
  };
}

export async function readPart(
  part: FolderPart,
  options: ChatOptions,
  files: Files,
): Promise<ReadStore> {
  const pdfs = part.files
    .filter((f) => kindOf(f) === "pdf")
    .sort((a, b) => b.lastModified - a.lastModified);
  const keep = async (file: File) => {
    const sha256 = await sha256Of(file);
    files.set(sha256, file);
    return sha256;
  };
  const found = await readFolder(part, options, {
    photo: async (file) => {
      const ready = await photoFile(file);
      return ready instanceof File ? keep(ready) : ready;
    },
    video: async (file) =>
      file.size <= MAX_VIDEO_BYTES && /\.(?:mp4|webm)$/i.test(file.name) ? keep(file) : null,
    sheet: async (file) => {
      const bytes = new Uint8Array(await file.arrayBuffer());
      let text = "";
      for (const b of bytes) text += String.fromCharCode(b);
      return post<string[][]>("intake/table", { xlsx: btoa(text) });
    },
  });
  const hint = part.name || (pdfs[0]?.name.replace(/\.pdf$/i, "") ?? "");
  if (pdfs.length === 0 || found.products.length > 0)
    return {
      ...found,
      hint,
      notes: [...found.notes, ...pdfs.map((f) => ({ code: "otherPdf" as const, what: f.name }))],
    };
  // The newest catalog of the folder; its words about the store lead, the folder completes them.
  const pdf = await readPdf(pdfs[0], options, files);
  const facts = { ...pdf.facts };
  for (const f of Object.keys(facts) as (keyof StoreFacts)[]) facts[f] ||= found.facts[f];
  return {
    ...pdf,
    facts,
    hint,
    notes: [
      ...pdf.notes,
      ...pdfs.slice(1).map((f) => ({ code: "otherPdf" as const, what: f.name })),
    ],
  };
}

// ---------------------------------------------------------------- what the page becomes

const text = (v: string | null | undefined) => v ?? "";

/** A page of the server as the cells of an import. */
export function cellsOf(page: SampleStoreCells): PackageStore {
  const s = Object.fromEntries(
    Object.entries(page).map(([k, v]) => [k, v === null ? "" : v]),
  ) as unknown as PackageStore;
  return {
    ...s,
    products: page.products.map(
      (p) =>
        ({
          ...Object.fromEntries(
            Object.entries(p).map(([k, v]) => [k, v === null && k !== "video" ? "" : v]),
          ),
          video: p.video ?? null,
        }) as unknown as PackageProduct,
    ),
    waiting: page.waiting ?? [],
  };
}

function kindFrom(products: { metal: string; material: string }[], before?: string): string {
  const metal = products.some((p) => p.metal) || before === "PRECIOUS";
  const fashion = products.some((p) => p.material) || before === "FASHION";
  if (before === "MIXED") return before;
  return metal && fashion ? "MIXED" : fashion ? "FASHION" : "PRECIOUS";
}

/**
 * The page after this import. Nothing that is there is lost: an empty value keeps the old one and photos are added.
 * A product is known by one of its photos, or by its number together with its name; any other is new.
 */
export function mergeStore(
  read: Pick<ReadStore, "facts" | "products">,
  slug: string,
  before: PackageStore | null,
): { store: PackageStore; tooMany: number } {
  const old = before?.products ?? [];
  const taken = new Set(old.map((p) => p.ref));
  const wanted = new Set(read.products.map((p) => p.ref).filter(Boolean));
  let next = 1;
  const free = () => {
    let ref: string;
    do ref = String(next++).padStart(2, "0");
    while (taken.has(ref) || wanted.has(ref));
    return ref;
  };
  const result = new Map<string, PackageProduct>();
  const waiting = new Set(before?.waiting);
  for (const p of read.products) {
    const same =
      old.find((o) => o.images.some((i) => p.images.some((n) => n.sha256 === i.sha256))) ??
      old.find((o) => p.ref && o.ref === p.ref && p.nameAz && fold(o.nameAz) === fold(p.nameAz));
    const earlier = same && (result.get(same.ref) ?? same);
    // Hidden until it has a good photo: the ones it still holds were turned down and do not come back with it (#738).
    const shown = same && waiting.has(same.ref) && !result.has(same.ref) ? undefined : earlier;
    const ref = same?.ref ?? (p.ref && !taken.has(p.ref) ? p.ref : free());
    taken.add(ref);
    const cells = earlier ? filled(p, earlier) : p;
    const unnamed = !cells.nameAz;
    result.set(ref, {
      ...cells,
      ref,
      nameAz: cells.nameAz || `Məhsul ${ref}`,
      nameEn: cells.nameEn || (unnamed ? `Item ${ref}` : ""),
      nameRu: cells.nameRu || (unnamed ? `Изделие ${ref}` : ""),
      images: shown
        ? [
            ...shown.images,
            ...p.images.filter((i) => !shown.images.some((o) => o.sha256 === i.sha256)),
          ].slice(0, 8)
        : p.images,
      video: shown?.video ?? p.video,
    });
  }
  const products = [...result.values()];
  const facts = read.facts;
  return {
    store: {
      slug,
      name: before?.name || facts.name,
      instagram: facts.instagram || text(before?.instagram),
      whatsapp: facts.whatsapp || text(before?.whatsapp),
      city: facts.city || text(before?.city),
      address: facts.address || text(before?.address),
      kind: kindFrom(products, before?.kind),
      descriptionAz: text(before?.descriptionAz),
      descriptionEn: text(before?.descriptionEn),
      descriptionRu: text(before?.descriptionRu),
      openingHours: text(before?.openingHours),
      products: products.slice(0, MAX_PRODUCTS),
      waiting: [],
    },
    tooMany: Math.max(0, products.length - MAX_PRODUCTS),
  };
}

// ---------------------------------------------------------------- saving

export const matchStore = (facts: Pick<StoreFacts, "name" | "instagram" | "whatsapp">) =>
  post<SampleMatch>("intake/match", {
    name: facts.name,
    instagram: facts.instagram,
    whatsapp: facts.whatsapp,
  });
const pageOf = (slug: string) => post<SampleMatch>("intake/match", { slug });
/** The page at an address, null when there is none. */
export const pageAt = (slug: string) =>
  pageOf(slug).catch((e: unknown) => {
    if (e instanceof IntakeError && e.status === 404) return null;
    throw e;
  });

/** One store after its import: what the result shows, and what undoing it needs. */
export type Imported = {
  id: number;
  store: PackageStore;
  strict: boolean;
  before: PackageStore | null;
  wasOpen: boolean;
  open: boolean;
  /** Ids of the products that were not there before. */
  added: number[];
  failedFiles: number;
  notes: IntakeNote[];
  /** Values the store has to be asked for, by field. */
  gaps: SampleImportResult["stores"][number]["gaps"];
};

export async function saveStore(
  store: PackageStore,
  match: SampleMatch | null,
  files: Files,
  strict: boolean,
  notes: IntakeNote[],
  onProgress: (done: number, total: number) => void,
): Promise<Imported> {
  const answer = await post<SampleImportResult>("import", {
    dryRun: false,
    ownFiles: !strict,
    stores: [store],
  });
  const [result] = answer.stores;
  if (result.state === "CLAIMED") throw new IntakeError("claimed");
  if (result.state === "FAILED") {
    const e = result.errors[0];
    throw new IntakeError(`cell:${[e?.ref, e?.field].filter(Boolean).join(" ")}`);
  }
  const jobs = [
    ...result.missing.map((m) => () => {
      const source = files.get(m.sha256);
      if (!source) return Promise.resolve(false);
      if (source instanceof File) return sendPhoto(m, source);
      const { productId, ...place } = m;
      return sendJson("POST", `${API}/products/${productId}/images`, {
        key: source.key,
        ...place,
      }).then((r) => r.ok);
    }),
    ...result.missingVideos.map((m) => () => {
      const source = files.get(m.sha256);
      return source instanceof File ? sendVideo(m, source) : Promise.resolve(false);
    }),
  ];
  const total = jobs.length;
  let done = 0;
  let failedFiles = 0;
  onProgress(done, total);
  const work = async () => {
    for (let job = jobs.shift(); job; job = jobs.shift()) {
      if (!(await job())) failedFiles++;
      onProgress(++done, total);
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, work));

  const now = await pageOf(store.slug);
  const before = match?.page ? cellsOf(match.page) : null;
  const refs = new Set(before?.products.map((p) => p.ref));
  const added = now.page!.products.flatMap((p, i) =>
    refs.has(text(p.ref)) ? [] : [now.products[i]],
  );
  let status = now.status;
  // A page somebody hid stays hidden: the store may have asked for it.
  if (status === "DRAFT") {
    const opened = await sendJson<AdminSampleStore>("PUT", `${API}/${now.id}/status`, {
      open: true,
    });
    if (opened.ok) status = "OPEN";
  }
  return {
    id: now.id!,
    store,
    strict,
    before,
    wasOpen: match?.status === "OPEN",
    open: status === "OPEN",
    added,
    failedFiles,
    notes,
    gaps: result.gaps,
  };
}

/** Puts the page back to what it was; a page this import made is deleted. */
export async function undoImport(done: Imported): Promise<boolean> {
  if (!done.before) return (await sendJson("DELETE", `${API}/${done.id}`, {})).ok;
  // Only a draft is opened by an import, so it becomes one again: a hidden page would not open the next time (#686).
  if (!done.wasOpen && done.open)
    await sendJson("PUT", `${API}/${done.id}/status`, { open: false, draft: true });
  let whole = true;
  for (const store of undoParts(done.before, done.store)) {
    const back = await sendJson<SampleImportResult>("POST", `${API}/import`, {
      dryRun: false,
      ownFiles: true,
      undo: true,
      stores: [store],
    });
    if (!back.ok) return false;
    const [result] = back.data.stores;
    if (result.state === "FAILED" || result.state === "CLAIMED") return false;
    // A photo that a strict package replaced is gone from the server and cannot be put back.
    whole &&= result.missing.length + result.missingVideos.length === 0;
  }
  // Last, so that a page that could not be put back has lost nothing.
  for (const id of done.added)
    if (!(await sendJson("DELETE", `${API}/${done.id}/products/${id}`, {})).ok) return false;
  return whole;
}

/** The requests that put a page back, each within the limit of one import (#686). */
export function undoParts(before: PackageStore, imported: PackageStore): PackageStore[] {
  const touched = new Set(imported.products.map((p) => p.ref));
  const waiting = new Set(before.waiting);
  // Sending a product shows it. One that waited for a photo is sent only when the import changed it, and is hidden
  // again by the requests after it. One without a photo gets its old values back there (#735).
  const products = before.products.filter(
    (p) => p.images.length > 0 && (!waiting.has(p.ref) || touched.has(p.ref)),
  );
  const parts: PackageStore[] = [];
  for (let i = 0; i === 0 || i < products.length; i += MAX_PRODUCTS)
    parts.push({ ...before, products: products.slice(i, i + MAX_PRODUCTS), waiting: [] });
  for (let i = 0; i < before.waiting.length; i += MAX_PRODUCTS) {
    const refs = before.waiting.slice(i, i + MAX_PRODUCTS);
    const bare = before.products.filter(
      (p) => p.images.length === 0 && refs.includes(p.ref) && touched.has(p.ref),
    );
    parts.push({ ...before, products: bare, waiting: refs });
  }
  return parts;
}

/** "4,2" as a person types it. */
const plainNumbers = (p: PackageProduct): PackageProduct => ({
  ...p,
  price: p.price.trim().replace(",", "."),
  weightGrams: p.weightGrams.trim().replace(",", "."),
});

/** A price typed by the admin is not the one of the post any more (#685). */
export function sourced(p: PackageProduct, saved: PackageStore): PackageProduct {
  const old = saved.products.find((o) => o.ref === p.ref);
  return !old || old.price === p.price ? p : { ...p, postUrl: "", postDate: "" };
}

/** Saves the store with the values an admin corrected on the result page. */
export async function saveEdited(done: Imported, store: PackageStore): Promise<string | null> {
  const odd = store.products.find((p) => THOUSANDS.test(p.price.trim()));
  if (odd) return `cell:${odd.ref} price_azn`;
  const answer = await sendJson<SampleImportResult>("POST", `${API}/import`, {
    dryRun: false,
    ownFiles: true,
    stores: [
      { ...store, products: store.products.map((p) => sourced(plainNumbers(p), done.store)) },
    ],
  });
  if (!answer.ok) return answer.errors.form ?? "server";
  const [result] = answer.data.stores;
  return result.state === "FAILED" || result.state === "CLAIMED"
    ? `cell:${[result.errors[0]?.ref, result.errors[0]?.field].filter(Boolean).join(" ")}`
    : null;
}

import { revalidateTag } from "next/cache";
import { SAMPLES_TAG } from "./live";

/**
 * A product that its seller hides, shows again or deletes changes the public pages at once:
 * the product page, the store page, the catalog and the home page read the API through the
 * "catalog" tag (./live.ts), and the prepared version of an unfinished product (#662) through
 * its own. Search is not cached here.
 */
export function renewCatalog() {
  for (const tag of ["catalog", SAMPLES_TAG]) revalidateTag(tag, { expire: 0 });
}

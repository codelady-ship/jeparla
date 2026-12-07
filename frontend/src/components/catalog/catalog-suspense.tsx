import { Suspense } from "react";
import { ProductGridSkeleton } from "@/components/product/product-grid";
import { Catalog, type CatalogProps } from "./catalog";
import { QueryGate } from "./query-gate";

/*
 * Runs while the HTML is parsed, before the first paint: an address with a query has
 * other results than the unfiltered preview, so the preview gives way to the skeleton.
 * The script follows the skeleton, which follows the preview.
 */
const HIDE_PREVIEW_IF_QUERY =
  "(function(s){if(location.search.length>1){var k=s.previousElementSibling;" +
  "k.previousElementSibling.hidden=true;k.hidden=false}})(document.currentScript)";

/**
 * The catalog for the address's query, streamed. Until it arrives, the static shell shows
 * the same catalog without a query (#332): on an address without one (most visits) the
 * first row and its LCP image are painted from the shell instead of after the streamed
 * part, which React reveals no sooner than 300 ms after the shell. An address with a query
 * shows the skeleton instead, as before (inline script on first load, <QueryGate> on an
 * in-app navigation).
 */
export function CatalogSuspense({
  loadingLabel,
  ...props
}: CatalogProps & {
  /** Accessible name of the skeleton. */
  loadingLabel: string;
}) {
  const preview = <Catalog {...props} searchParams={Promise.resolve({})} preview />;
  const skeleton = <ProductGridSkeleton label={loadingLabel} />;
  return (
    <Suspense
      fallback={
        // useSearchParams() in <QueryGate> is read in the browser only: the shell carries
        // this fallback, with the script choosing between the two.
        <Suspense
          fallback={
            <>
              {/* Never hydrated (the streamed list replaces it first): inert, so a tap
                  cannot land on a control that does nothing. */}
              <div inert>{preview}</div>
              <div hidden>{skeleton}</div>
              <script dangerouslySetInnerHTML={{ __html: HIDE_PREVIEW_IF_QUERY }} />
            </>
          }
        >
          <QueryGate preview={preview} skeleton={skeleton} />
        </Suspense>
      }
    >
      <Catalog {...props} />
    </Suspense>
  );
}

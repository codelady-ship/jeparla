"use client";

import { useSearchParams } from "next/navigation";
import type { ReactNode } from "react";

/**
 * While the catalog streams after an in-app navigation: the unfiltered preview only when
 * the new address has no query, the skeleton otherwise (<CatalogSuspense>, #332).
 */
export function QueryGate({ preview, skeleton }: { preview: ReactNode; skeleton: ReactNode }) {
  return useSearchParams().size > 0 ? skeleton : <div inert>{preview}</div>;
}

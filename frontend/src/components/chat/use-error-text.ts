"use client";

import { useTranslations } from "next-intl";
import { isMessage } from "@/lib/api/problem";
import { PASSWORD_MIN } from "@/lib/auth/schemas";

/** An error as the forms know it: the API's own sentence, or a key of the shared error texts. */
export function useErrorText() {
  const t = useTranslations();
  return (key: string): string => {
    if (isMessage(key)) return key;
    for (const space of ["Merchant.errors", "Sell.errors", "Auth.errors"]) {
      const path = `${space}.${key}`;
      if (t.has(path as never)) return t(path as never, { min: PASSWORD_MIN } as never);
    }
    return t("Merchant.errors.server");
  };
}

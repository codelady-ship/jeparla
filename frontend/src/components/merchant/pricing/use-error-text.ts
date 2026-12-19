"use client";

import { useTranslations } from "next-intl";
import { isMessage } from "@/lib/api/problem";

/** Errors of this page, then those every cabinet form knows; anything else is "server". */
const OWN = [
  "numberInvalid",
  "required",
  "endBeforeStart",
  "noProducts",
  "tooManyProducts",
  "ruleEmpty",
] as const;
const SHARED = ["unavailable", "network", "sessionExpired", "rateLimited", "server"] as const;

/** An error key or the backend's own sentence as text in the visitor's language. */
export function useErrorText() {
  const t = useTranslations("Merchant.smartPricing.errors");
  const te = useTranslations("Merchant.errors");
  return (error: string | undefined): string | undefined => {
    if (!error) return undefined;
    if (isMessage(error)) return error;
    const own = OWN.find((k) => k === error);
    return own ? t(own) : te(SHARED.find((k) => k === error) ?? "server");
  };
}

const WEIGHTS = [4, 1, 8, 6, 2, 7, 5, 3];

/** Where anyone can look a VOEN up at the State Tax Service; the page has no API, so a person checks it. */
export const TAX_REGISTER_URL = "https://new.e-taxes.gov.az/etaxes/services/taxpayer-info";

/**
 * Whether a VOEN can exist: 10 digits, the 9th a check digit over the first eight, the last 1 for a legal
 * person or 2 for a natural person. Same rule as the backend's TaxId (#469), which names the source.
 * It does not say that the number is registered or whose it is.
 */
export function isTaxId(value: string): boolean {
  if (!/^\d{9}[12]$/.test(value)) return false;
  return WEIGHTS.reduce((sum, w, i) => sum + w * Number(value[i]), 0) % 11 === Number(value[8]);
}

/** The legal form a valid number stands for. */
export const taxIdLegalType = (taxId: string): "COMPANY" | "SOLE_TRADER" =>
  taxId.endsWith("1") ? "COMPANY" : "SOLE_TRADER";

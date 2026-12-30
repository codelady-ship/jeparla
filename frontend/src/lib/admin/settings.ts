import Big from "big.js";
import { z } from "zod";
import { percentChange } from "@/lib/pricing";
import type { Decimal } from "@/types/api";
import { REASON_MAX, REASON_MIN } from "./decisions";

/**
 * Admin forms that are not a status decision: catalog settings, role changes
 * and the metal price override. The dialogs and the route handlers parse with
 * the same schemas; messages are keys under Admin.errors.
 */

const METALS = ["GOLD", "SILVER", "PLATINUM", "PALLADIUM"] as const;
/** The roles the API gives: ADMIN is never granted from the panel (docs/RBAC.md, #539). */
export const ROLES = ["USER", "MERCHANT"] as const;

const reason = z.string().trim().min(REASON_MIN, "reasonRequired").max(REASON_MAX, "reasonTooLong");

const text = (max: number) => z.string().trim().min(1, "required").max(max, "tooLong");

export const categorySchema = z.object({
  slug: z
    .string()
    .trim()
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "slugFormat")
    .min(2, "slugFormat")
    .max(40, "tooLong"),
  parentId: z.number().int().positive().nullable().default(null),
  name: z.object({ az: text(60), en: text(60), ru: text(60) }),
});

/**
 * An occasion collection (#115): the page address, three names and whether it is shown.
 * Hidden collections leave the site and the seller form but keep their tags.
 */
export const collectionSchema = z.object({
  slug: z
    .string()
    .trim()
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "slugFormat")
    .min(2, "slugFormat")
    .max(40, "tooLong"),
  name: z.object({ az: text(60), en: text(60), ru: text(60) }),
  active: z.boolean().default(true),
});

/** The new order: every collection id exactly once (the server checks the set). */
export const collectionOrderSchema = z.object({
  ids: z
    .array(z.number().int().positive())
    .min(1)
    .max(200)
    .refine((ids) => new Set(ids).size === ids.length, "invalid"),
});

/** A holiday for store campaigns (#360): three names and its day. */
export const holidaySchema = z.object({
  name: z.object({ az: text(60), en: text(60), ru: text(60) }),
  day: z.iso.date("required"),
  yearly: z.boolean(),
  active: z.boolean(),
});

/** A question of the guided WhatsApp message (#361); an answer without an id is new. */
export const promptSchema = z.object({
  categoryId: z.number().int().positive().nullable(),
  title: z.object({ az: text(80), en: text(80), ru: text(80) }),
  reply: z.object({
    az: z.string().max(1000, "tooLong"),
    en: z.string().max(1000, "tooLong"),
    ru: z.string().max(1000, "tooLong"),
  }),
  sizeGuide: z.boolean(),
  preciousOnly: z.boolean(),
  sortOrder: z.number().int().min(0).max(100_000),
  active: z.boolean(),
  options: z
    .array(
      z.object({
        id: z.number().int().positive().nullable(),
        label: z.object({ az: text(80), en: text(80), ru: text(80) }),
      }),
    )
    .min(2, "promptOptions")
    .max(20, "promptOptions"),
});

export const finenessSchema = z.object({
  metal: z.enum(METALS),
  value: z.number("valueRange").int("valueRange").min(1, "valueRange").max(999, "valueRange"),
  label: text(20),
});

/** One pair: search treats the two words as the same query, both ways. */
export const synonymSchema = z
  .object({ term: text(60), synonym: text(60) })
  .refine((v) => v.term.toLowerCase() !== v.synonym.toLowerCase(), {
    path: ["synonym"],
    message: "invalid",
  });

export const roleSchema = z.object({ role: z.enum(ROLES), reason });

/** Block or unblock an account; the reason goes to the audit log. */
export const userStatusSchema = z.object({ status: z.enum(["ACTIVE", "BLOCKED"]), reason });

/** AZN per troy ounce, at most 2 decimals; NUMERIC on the backend, never a float. */
const DECIMAL = /^\d{1,7}(\.\d{1,2})?$/;

export const overrideSchema = z.object({
  pricePerOunce: z
    .string()
    .trim()
    .transform((v) => v.replace(",", "."))
    .refine((v) => DECIMAL.test(v) && new Big(v).gt(0), "priceFormat"),
  reason,
  /** The admin ticked "I checked the source" for a change above the sanity limit. */
  confirmLarge: z.boolean().optional().default(false),
});

/** Above this daily change (percent) a price is never applied without a person (PLAN 5.10). */
export const SANITY_LIMIT = "10";

/** Percent change from the price in use and whether it is above the sanity limit. */
export function priceJump(current: Decimal, next: Decimal): { change: Decimal; large: boolean } {
  const change = percentChange(current, next);
  return { change, large: new Big(change).abs().gt(SANITY_LIMIT) };
}

export type CategoryInput = z.infer<typeof categorySchema>;
export type CollectionInput = z.infer<typeof collectionSchema>;
export type HolidayInput = z.infer<typeof holidaySchema>;
export type FinenessInput = z.infer<typeof finenessSchema>;
export type SynonymInput = z.infer<typeof synonymSchema>;
export type RoleInput = z.infer<typeof roleSchema>;
export type OverrideInput = z.infer<typeof overrideSchema>;

/** Zod issues as { field: messageKey }, the first issue of each field. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const i of error.issues) {
    const key = i.path.length ? i.path.map(String).join(".") : "form";
    out[key] ??= i.message;
  }
  return out;
}

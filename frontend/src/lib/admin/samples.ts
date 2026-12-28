import { z } from "zod";
import { normalizePhone, storeStep } from "@/lib/seller/schemas";

/** Admin forms and calls of the sample stores (#646). The backend checks the role and every value again. */

export const sampleStoreSchema = z.object({
  name: z.string().trim().min(2, "required").max(80, "tooLong"),
  instagram: z.string().trim().min(1, "required").max(200, "tooLong"),
  whatsapp: z
    .string()
    .trim()
    .refine((v) => v === "" || normalizePhone(v) !== null, "invalid"),
  city: z.string().trim().max(60, "tooLong"),
  address: z.string().trim().max(200, "tooLong"),
  kind: storeStep.shape.sellerKind,
});

const ID = "[1-9]\\d{0,17}";
/** The only calls the panel's route passes on, with the method of each. */
const CALLS: [method: string, path: RegExp][] = [
  ["POST", /^$/],
  ["POST", /^import$/],
  ["PUT", new RegExp(`^${ID}/status$`)],
  ["PUT", new RegExp(`^${ID}/products/${ID}/status$`)],
  ["DELETE", new RegExp(`^${ID}/products/${ID}$`)],
  ["POST", /^intake\/(?:match|table|pdf|pdf\/uploads)$/],
  ["DELETE", new RegExp(`^${ID}$`)],
  ["POST", new RegExp(`^${ID}/link$`)],
  ["DELETE", new RegExp(`^${ID}/link$`)],
  ["DELETE", new RegExp(`^${ID}/requests/${ID}$`)],
  ["POST", new RegExp(`^products/${ID}/images/uploads$`)],
  ["POST", new RegExp(`^products/${ID}/images$`)],
  ["POST", new RegExp(`^products/${ID}/video/uploads$`)],
  ["POST", new RegExp(`^products/${ID}/video$`)],
];

export function sampleCall(method: string, path: string[]): string | null {
  const joined = path.join("/");
  if (!CALLS.some(([m, p]) => m === method && p.test(joined))) return null;
  return `/admin/sample-stores${joined && `/${joined}`}`;
}

import { z } from "zod";
import { normalizePhone } from "@/lib/seller/schemas";

/** The request form of a sample page (#646), checked in the browser and in the route handler. */
export const sampleRequestSchema = z.object({
  kind: z.enum(["OWNER", "REMOVE"]),
  phone: z
    .string()
    .trim()
    .max(32)
    .refine((v) => normalizePhone(v) !== null, "phoneInvalid"),
  note: z.string().trim().max(500).optional(),
});

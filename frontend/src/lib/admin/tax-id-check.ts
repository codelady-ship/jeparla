import { z } from "zod";

/** POST /api/v1/admin/stores/{id}/tax-id-check (#478): the number the admin looked up. */
export const taxIdCheckSchema = z.object({ taxId: z.string().regex(/^\d{10}$/) });

/** The answer: no open check any more. */
export type TaxIdCheck = { taxIdNeedsCheck: boolean };

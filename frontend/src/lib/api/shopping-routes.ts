import { z } from "zod";
import { readJson, readSession } from "@/lib/auth/server";

/**
 * Shared parts of the cart and price target route handlers (#359). Roles and ownership are
 * the backend's decision; these only check the shape before anything is forwarded, and give
 * the sample data mode its signed-in demo account.
 */
export const productIdOf = (raw: string): number | null => {
  const id = Number(raw);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
};

export const notFound = () => Response.json({ error: "not_found" }, { status: 404 });

const amount = z.string().regex(/^\d{1,10}(\.\d{1,2})?$/);

export const importSchema = z.object({
  productIds: z.array(z.number().int().positive()).max(100),
  prices: z
    .array(
      z.object({
        productId: z.number().int().positive(),
        amount,
        currency: z.string().regex(/^[A-Z]{3}$/),
        savedAt: z.string().max(40),
      }),
    )
    .max(100)
    .optional(),
});

export const targetSchema = z.object({ amount, currency: z.literal("AZN") });

export const settingsSchema = z.object({
  emailEnabled: z.boolean(),
  storeNewsEnabled: z.boolean().optional(),
});

/** The parsed body, or the 400 answer. */
export async function readBody<T extends z.ZodType>(
  request: Request,
  schema: T,
): Promise<z.infer<T> | Response> {
  const parsed = schema.safeParse(await readJson(request));
  return parsed.success
    ? parsed.data
    : Response.json({ errors: { form: "invalid" } }, { status: 400 });
}

/** Sample data mode: the demo account's key, or 401 for a guest. */
export async function mockUser(): Promise<string | Response> {
  const session = await readSession();
  return session
    ? session.email
    : Response.json({ errors: { form: "sessionExpired" } }, { status: 401 });
}

export const limitReached = (code: string) =>
  Response.json({ errors: { form: "limit" }, code }, { status: 409 });

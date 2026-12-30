import { hasLocale } from "next-intl";
import { getTranslations } from "next-intl/server";
import { routing } from "@/i18n/routing";
import { api, USING_MOCK } from "@/lib/api";
import { apiFetch } from "@/lib/api/http";
import { CONTACT_PROMPTS } from "@/lib/api/mock/contact-prompts";
import type { ContactPrompt, GuidedMessage } from "@/types/contact-prompts";

/** The sample questions of a product: of its category, the one above and every product. */
async function sample(id: number): Promise<ContactPrompt[]> {
  const [[product], categories] = await Promise.all([
    api.getProductsByIds([id]),
    api.listCategories(),
  ]);
  const own = categories.find((c) => c.id === product?.categoryId);
  return CONTACT_PROMPTS.filter(
    (p) => p.categoryId === null || p.categoryId === own?.id || p.categoryId === own?.parentId,
  );
}

/**
 * Questions of the guided WhatsApp message (#361) with the window's own texts in one language:
 * asked for only when a buyer opens it, so the product page carries neither.
 */
export async function GET(request: Request) {
  const query = new URL(request.url).searchParams;
  const id = Number(query.get("product"));
  const locale = query.get("locale");
  if (!Number.isSafeInteger(id) || id <= 0 || !hasLocale(routing.locales, locale))
    return new Response(null, { status: 400 });
  try {
    const [prompts, t, tc] = await Promise.all([
      USING_MOCK ? sample(id) : apiFetch<ContactPrompt[]>(`/products/${id}/contact-prompts`),
      getTranslations({ locale, namespace: "Pdp.guided" }),
      getTranslations({ locale, namespace: "Common" }),
    ]);
    const body: GuidedMessage = {
      labels: {
        title: t("title"),
        text: t("text"),
        sizeGuide: t("sizeGuide"),
        send: t("send"),
        close: tc("close"),
      },
      prompts: prompts.map((p) => ({
        id: p.id,
        title: p.title[locale],
        sizeGuide: p.sizeGuide,
        options: p.options.map((o) => ({ id: o.id, label: o.label[locale] })),
      })),
    };
    return Response.json(body, { headers: { "Cache-Control": "public, max-age=300" } });
  } catch {
    return new Response(null, { status: 503 });
  }
}

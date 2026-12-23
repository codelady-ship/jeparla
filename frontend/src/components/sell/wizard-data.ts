import type { Messages } from "next-intl";
import type { Locale } from "@/i18n/routing";
import { api } from "@/lib/api";

/** What the seller wizard needs from the server, the same on /sell and in the cabinet (#533). */
export async function wizardOptions(locale: Locale) {
  const [categories, finenesses] = await Promise.all([api.listCategories(), api.listFinenesses()]);
  return {
    categories: categories
      .filter((c) => c.parentId === null)
      .map((c) => ({ value: c.slug, label: c.name[locale] })),
    finenesses: finenesses.map((f) => ({ value: String(f.id), label: f.label })),
  };
}

export const wizardMessages = (m: Messages) => ({
  Common: m.Common,
  Errors: m.Errors,
  Sell: m.Sell,
  Auth: m.Auth,
  Merchant: {
    // The step 4 photo field is the product form's (#317), with its photo fit labels (#327).
    form: { images: m.Merchant.form.images },
    imageFit: m.Merchant.imageFit,
    // The last screen sends the step 3 documents as the cabinet does (#535).
    documents: m.Merchant.documents,
  },
});

import { AdminPage, first } from "@/components/admin/admin-page";
import { AdminIntl, adminMetadata } from "@/components/admin/admin-shell";
import { CatalogSettings } from "@/components/admin/catalog-settings";
import { ContactPrompts } from "@/components/admin/contact-prompts";
import { Holidays } from "@/components/admin/holidays";
import { pageParam } from "@/components/ui/pager";
import { searchParam } from "@/lib/admin/filter";
import { adminContext } from "@/lib/admin/server";

export const generateMetadata = () => adminMetadata("catalog");

type SP = PageProps<"/[locale]/admin/catalog">["searchParams"];

/** ?q= and ?page= belong to the synonyms, the only list here that grows. */
async function Settings({ searchParams }: { searchParams: SP }) {
  const [{ api }, sp] = await Promise.all([adminContext(), searchParams]);
  const q = searchParam(first(sp.q));
  const [categories, collections, prompts, holidays, finenesses, synonyms] = await Promise.all([
    api.categories(),
    api.collections(),
    api.contactPrompts(),
    api.holidays(),
    api.finenesses(),
    api.synonyms({ q, page: pageParam(sp.page) }),
  ]);
  return (
    <AdminIntl>
      <div className="flex flex-col gap-10">
        <CatalogSettings
          categories={categories}
          collections={collections}
          finenesses={finenesses}
          synonyms={synonyms}
          synonymQuery={q}
        />
        <ContactPrompts initial={prompts} categories={categories} />
        <Holidays initial={holidays} />
      </div>
    </AdminIntl>
  );
}

export default function Page({ searchParams }: PageProps<"/[locale]/admin/catalog">) {
  return (
    <AdminPage page="catalog">
      <Settings searchParams={searchParams} />
    </AdminPage>
  );
}

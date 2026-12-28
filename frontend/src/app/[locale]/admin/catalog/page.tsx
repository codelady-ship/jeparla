import { AdminPage, first } from "@/components/admin/admin-page";
import { AdminIntl, adminMetadata } from "@/components/admin/admin-shell";
import { CatalogSettings } from "@/components/admin/catalog-settings";
import { pageParam } from "@/components/ui/pager";
import { searchParam } from "@/lib/admin/filter";
import { adminContext } from "@/lib/admin/server";

export const generateMetadata = () => adminMetadata("catalog");

type SP = PageProps<"/[locale]/admin/catalog">["searchParams"];

/** ?q= and ?page= belong to the synonyms, the only list here that grows. */
async function Settings({ searchParams }: { searchParams: SP }) {
  const [{ api }, sp] = await Promise.all([adminContext(), searchParams]);
  const q = searchParam(first(sp.q));
  const [categories, collections, finenesses, synonyms] = await Promise.all([
    api.categories(),
    api.collections(),
    api.finenesses(),
    api.synonyms({ q, page: pageParam(sp.page) }),
  ]);
  return (
    <AdminIntl>
      <CatalogSettings
        categories={categories}
        collections={collections}
        finenesses={finenesses}
        synonyms={synonyms}
        synonymQuery={q}
      />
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

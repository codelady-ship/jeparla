import { AdminPage, first } from "@/components/admin/admin-page";
import { AdminIntl, adminMetadata } from "@/components/admin/admin-shell";
import { AuditList } from "@/components/admin/audit-list";
import { pageParam } from "@/components/ui/pager";
import { pageOrLast } from "@/lib/catalog/page-or-last";
import { AUDIT_FILTERS, pickStatus, searchParam } from "@/lib/admin/filter";
import { adminContext } from "@/lib/admin/server";

export const generateMetadata = () => adminMetadata("audit");

type SP = PageProps<"/[locale]/admin/audit">["searchParams"];

async function List({ searchParams }: { searchParams: SP }) {
  const [{ api }, sp] = await Promise.all([adminContext(), searchParams]);
  const q = searchParam(first(sp.q));
  const status = pickStatus(first(sp.status), AUDIT_FILTERS, "ALL");
  const data = await pageOrLast(pageParam(sp.page), (page) =>
    api.audit({ target: status === "ALL" ? undefined : status, q, page }),
  );
  return (
    <AdminIntl>
      <AuditList data={data} initialQuery={q} initialStatus={status} />
    </AdminIntl>
  );
}

export default function Page({ searchParams }: PageProps<"/[locale]/admin/audit">) {
  return (
    <AdminPage page="audit">
      <List searchParams={searchParams} />
    </AdminPage>
  );
}

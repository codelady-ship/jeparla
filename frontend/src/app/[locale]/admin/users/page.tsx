import { AdminPage, first } from "@/components/admin/admin-page";
import { AdminIntl, adminMetadata } from "@/components/admin/admin-shell";
import { UsersList } from "@/components/admin/users-list";
import { pageParam } from "@/components/ui/pager";
import { pickStatus, searchParam, USER_FILTERS } from "@/lib/admin/filter";
import { adminContext } from "@/lib/admin/server";

export const generateMetadata = () => adminMetadata("users");

type SP = PageProps<"/[locale]/admin/users">["searchParams"];

async function List({ searchParams }: { searchParams: SP }) {
  const [{ api }, sp] = await Promise.all([adminContext(), searchParams]);
  const q = searchParam(first(sp.q));
  const status = pickStatus(first(sp.status), USER_FILTERS, "ALL");
  const data = await api.users({
    role: status === "ALL" ? undefined : status,
    q,
    page: pageParam(sp.page),
  });
  return (
    <AdminIntl>
      <UsersList data={data} initialQuery={q} initialStatus={status} />
    </AdminIntl>
  );
}

export default function Page({ searchParams }: PageProps<"/[locale]/admin/users">) {
  return (
    <AdminPage page="users">
      <List searchParams={searchParams} />
    </AdminPage>
  );
}

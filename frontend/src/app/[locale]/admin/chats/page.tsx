import { getTranslations } from "next-intl/server";
import { AdminPage, first } from "@/components/admin/admin-page";
import { adminMetadata } from "@/components/admin/admin-shell";
import { ProductChats } from "@/components/admin/product-chats";
import { TeamChats } from "@/components/admin/team-chats";
import { Link } from "@/i18n/navigation";
import { cn } from "cn";

export const generateMetadata = () => adminMetadata("chats");

type SP = PageProps<"/[locale]/admin/chats">["searchParams"];

async function Tabs({ searchParams }: { searchParams: SP }) {
  const [sp, t] = await Promise.all([searchParams, getTranslations("Admin.chats")]);
  const products = first(sp.tab) === "products";
  const tab = (href: string, label: string, current: boolean) => (
    <Link
      href={href}
      prefetch={false}
      aria-current={current ? "page" : undefined}
      className={cn(
        "-mb-px flex h-11 items-center border-b-2 px-3 outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
        current
          ? "border-primary font-semibold"
          : "border-transparent text-muted-foreground hover:text-foreground",
      )}
    >
      {label}
    </Link>
  );
  return (
    <div className="flex flex-col gap-6">
      <nav aria-label={t("tabs")} className="flex gap-1 border-b">
        {tab("/admin/chats", t("team.tab"), !products)}
        {tab("/admin/chats?tab=products", t("productsTab"), products)}
      </nav>
      {products ? (
        <ProductChats searchParams={searchParams} />
      ) : (
        <TeamChats searchParams={searchParams} />
      )}
    </div>
  );
}

/** Who writes to the team (#641), and which sellers add products by chat (#632). */
export default function Page({ searchParams }: PageProps<"/[locale]/admin/chats">) {
  return (
    <AdminPage page="chats">
      <Tabs searchParams={searchParams} />
    </AdminPage>
  );
}

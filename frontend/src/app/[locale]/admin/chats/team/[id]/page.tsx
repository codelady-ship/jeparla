import { ArrowLeft } from "lucide-react";
import { locale as rootLocale } from "next/root-params";
import { hasLocale } from "next-intl";
import { getMessages, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { AdminPage } from "@/components/admin/admin-page";
import { adminMetadata } from "@/components/admin/admin-shell";
import { AdminTeamChat } from "@/components/admin/admin-team-chat";
import { IntlProvider } from "@/components/i18n/intl-provider";
import { teamChatMessages } from "@/components/team-chat/messages";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { listHref, Pager, pageParam } from "@/components/ui/pager";
import { Link } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { adminContext } from "@/lib/admin/server";

// Private: one sample id prerenders the static shell, as on the product chat page.
export function generateStaticParams() {
  return [{ id: "0" }];
}

export const generateMetadata = () => adminMetadata("chats");

type Props = PageProps<"/[locale]/admin/chats/team/[id]">;

async function Chat({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  const locale = await rootLocale();
  if (!hasLocale(routing.locales, locale)) return null;
  const [{ api }, { id: raw }, sp] = await Promise.all([adminContext(), params, searchParams]);
  const id = Number(raw);
  if (!Number.isSafeInteger(id) || id <= 0) notFound();
  const page = pageParam(sp.page);
  const [detail, t, tc, m] = await Promise.all([
    api.teamChat(id, page),
    getTranslations("Admin.chats.team"),
    getTranslations("Admin.chats"),
    getMessages({ locale }),
  ]);
  if (!detail) notFound();
  const { chat, messages } = detail;

  return (
    <IntlProvider locale={locale} messages={{ ...teamChatMessages(m), Admin: m.Admin }}>
      <div className="flex max-w-3xl flex-col gap-6">
        <div className="flex flex-col gap-2">
          <h2 className="text-2xl break-words">{chat.name}</h2>
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <Badge variant="outline">{t(`writer.${chat.writer}`)}</Badge>
            {chat.status === "CLOSED" && <Badge variant="outline">{t("closed")}</Badge>}
            {chat.contact && <span className="break-all tabular-nums">{chat.contact}</span>}
            {chat.contact && chat.writer === "GUEST" && <span>{t("unconfirmed")}</span>}
          </div>
        </div>
        <Pager
          page={page}
          totalPages={messages.totalPages}
          href={(p) => listHref(`/admin/chats/team/${id}`, { page: p })}
          labels={{
            pagination: tc("pagination"),
            prev: tc("prev"),
            next: tc("next"),
            page: tc("page", { page: page + 1, total: messages.totalPages }),
          }}
        />
        <AdminTeamChat
          key={page}
          chat={chat}
          messages={messages.content}
          live={page >= messages.totalPages - 1}
        />
        <Link
          href="/admin/chats"
          className={buttonVariants({ variant: "outline", size: "lg", className: "self-start" })}
        >
          <ArrowLeft aria-hidden />
          {tc("back")}
        </Link>
      </div>
    </IntlProvider>
  );
}

/** One conversation with the team from its first message, with the answer below it (#641). */
export default function Page({ params, searchParams }: Props) {
  return (
    <AdminPage page="chats">
      <Chat params={params} searchParams={searchParams} />
    </AdminPage>
  );
}

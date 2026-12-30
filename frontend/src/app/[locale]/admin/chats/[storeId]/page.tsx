import { ArrowLeft } from "lucide-react";
import { locale as rootLocale } from "next/root-params";
import { hasLocale } from "next-intl";
import { getMessages, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { AdminChat } from "@/components/admin/admin-chat";
import { ChatLinks } from "@/components/admin/chat-links";
import { AdminPage, first } from "@/components/admin/admin-page";
import { adminMetadata } from "@/components/admin/admin-shell";
import { chatMessages } from "@/components/chat/chat-messages";
import { ListAndChat } from "@/components/chat/list-and-chat";
import { StopCard } from "@/components/chat/history";
import { IntlProvider } from "@/components/i18n/intl-provider";
import { buttonVariants } from "@/components/ui/button";
import { listHref, Pager, pageParam } from "@/components/ui/pager";
import { Link } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { searchParam } from "@/lib/admin/filter";
import { adminContext } from "@/lib/admin/server";
import { api as publicApi } from "@/lib/api";
import { chatOptions } from "@/lib/merchant/chat/options";
import { bakuDateTime } from "@/lib/merchant/intake";

// Private: one sample id prerenders the static shell, as on the cabinet's product pages.
export function generateStaticParams() {
  return [{ storeId: "0" }];
}

export const generateMetadata = () => adminMetadata("chats");

type Props = PageProps<"/[locale]/admin/chats/[storeId]">;

async function Chat({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  const locale = await rootLocale();
  if (!hasLocale(routing.locales, locale)) return null;
  const [{ api }, { storeId }, sp] = await Promise.all([adminContext(), params, searchParams]);
  const id = Number(storeId);
  if (!Number.isSafeInteger(id) || id <= 0) notFound();
  const page = pageParam(sp.page);
  const q = searchParam(first(sp.q));
  const list = pageParam(sp.list);
  const [detail, around, categories, finenesses, t, tm] = await Promise.all([
    api.chat(id, page),
    // The list is only beside the chat: without it the chat can still be read.
    api.chats({ q, page: list }).catch(() => null),
    publicApi.listCategories(),
    publicApi.listFinenesses(),
    getTranslations("Admin.chats"),
    getTranslations("Product.material"),
  ]);
  if (!detail) notFound();
  const { chat, messages, photos } = detail;
  const others = around?.content.length ? around.content : [chat];
  const pager = (
    <Pager
      page={page}
      totalPages={messages.totalPages}
      href={(p) => listHref(`/admin/chats/${id}`, { q, list, page: p })}
      labels={{
        pagination: t("pagination"),
        prev: t("prev"),
        next: t("next"),
        page: t("page", { page: page + 1, total: messages.totalPages }),
      }}
    />
  );

  return (
    <IntlProvider locale={locale} messages={chatMessages(await getMessages({ locale }))}>
      <ListAndChat
        open
        list={
          <ChatLinks
            label={t("stores")}
            current={id}
            links={others.map((c) => ({
              id: c.storeId,
              href: listHref(`/admin/chats/${c.storeId}`, { q, list }),
              name: c.storeName,
              at: bakuDateTime(c.lastAt),
              text: c.lastText,
            }))}
          />
        }
      >
        <Link
          href={listHref("/admin/chats", { tab: "products", q, page: list })}
          className={buttonVariants({
            variant: "outline",
            size: "lg",
            className: "h-11 self-start",
          })}
        >
          <ArrowLeft aria-hidden />
          {t("back")}
        </Link>
        <div className="flex flex-col gap-1">
          <h2 className="text-2xl break-words">{chat.storeName}</h2>
          <p className="text-sm text-muted-foreground">
            {t("messages", { count: chat.messages })},{" "}
            {t("counts", { sent: chat.sent, unfinished: chat.unfinished })}
          </p>
        </div>
        {chat.stop && (
          <div className="rounded-lg border bg-card p-4">
            <StopCard stop={chat.stop} />
          </div>
        )}
        {pager}
        <AdminChat
          messages={messages.content}
          options={chatOptions("MIXED", categories, finenesses, locale, tm)}
          photos={photos}
          seller={chat.storeName}
        />
        {pager}
      </ListAndChat>
    </IntlProvider>
  );
}

/** One seller's chat from its first message, to read only (#632). */
export default function Page({ params, searchParams }: Props) {
  return (
    <AdminPage page="chats">
      <Chat params={params} searchParams={searchParams} />
    </AdminPage>
  );
}

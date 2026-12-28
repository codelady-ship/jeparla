import { ArrowLeft } from "lucide-react";
import { locale as rootLocale } from "next/root-params";
import { hasLocale } from "next-intl";
import { getMessages, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { AdminChat } from "@/components/admin/admin-chat";
import { AdminPage } from "@/components/admin/admin-page";
import { adminMetadata } from "@/components/admin/admin-shell";
import { chatMessages } from "@/components/chat/chat-messages";
import { StopCard } from "@/components/chat/history";
import { IntlProvider } from "@/components/i18n/intl-provider";
import { buttonVariants } from "@/components/ui/button";
import { listHref, Pager, pageParam } from "@/components/ui/pager";
import { Link } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { adminContext } from "@/lib/admin/server";
import { api as publicApi } from "@/lib/api";
import { chatOptions } from "@/lib/merchant/chat/options";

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
  const [detail, categories, finenesses, t, tm] = await Promise.all([
    api.chat(id, page),
    publicApi.listCategories(),
    publicApi.listFinenesses(),
    getTranslations("Admin.chats"),
    getTranslations("Product.material"),
  ]);
  if (!detail) notFound();
  const { chat, messages, photos } = detail;
  const pager = (
    <Pager
      page={page}
      totalPages={messages.totalPages}
      href={(p) => listHref(`/admin/chats/${id}`, { page: p })}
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
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-1">
          <h2 className="text-2xl break-words">{chat.storeName}</h2>
          <p className="text-sm text-muted-foreground">
            {t("messages", { count: chat.messages })},{" "}
            {t("counts", { sent: chat.sent, unfinished: chat.unfinished })}
          </p>
        </div>
        {chat.stop && (
          <div className="max-w-3xl rounded-lg border bg-card p-4">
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
        <Link
          href="/admin/chats?tab=products"
          className={buttonVariants({ variant: "outline", size: "lg", className: "self-start" })}
        >
          <ArrowLeft aria-hidden />
          {t("back")}
        </Link>
      </div>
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

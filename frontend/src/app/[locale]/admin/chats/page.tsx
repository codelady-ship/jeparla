import { ArrowRight, Search } from "lucide-react";
import { locale as rootLocale } from "next/root-params";
import { hasLocale } from "next-intl";
import { getMessages, getTranslations } from "next-intl/server";
import { AdminPage, first } from "@/components/admin/admin-page";
import { adminMetadata } from "@/components/admin/admin-shell";
import { chatMessages } from "@/components/chat/chat-messages";
import { ListAndChat } from "@/components/chat/list-and-chat";
import { StopCard } from "@/components/chat/history";
import { IntlProvider } from "@/components/i18n/intl-provider";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { listHref, Pager, pageParam } from "@/components/ui/pager";
import { Link } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { searchParam } from "@/lib/admin/filter";
import { adminContext } from "@/lib/admin/server";
import { bakuDateTime } from "@/lib/merchant/intake";

export const generateMetadata = () => adminMetadata("chats");

type SP = PageProps<"/[locale]/admin/chats">["searchParams"];

async function Chats({ searchParams }: { searchParams: SP }) {
  const locale = await rootLocale();
  if (!hasLocale(routing.locales, locale)) return null;
  const [{ api }, sp, t, ts] = await Promise.all([
    adminContext(),
    searchParams,
    getTranslations("Admin.chats"),
    getTranslations("Admin.storeStatus"),
  ]);
  const q = searchParam(first(sp.q));
  const page = pageParam(sp.page);
  const apart = pageParam(sp.apart);
  const [data, without] = await Promise.all([
    api.chats({ q, page }),
    api.sellersWithoutStore({ page: apart }),
  ]);
  const labels = (at: number, total: number) => ({
    pagination: t("pagination"),
    prev: t("prev"),
    next: t("next"),
    page: t("page", { page: at + 1, total }),
  });

  return (
    <IntlProvider locale={locale} messages={chatMessages(await getMessages({ locale }))}>
      <ListAndChat
        list={
          <section aria-labelledby="chats-stores" className="flex flex-col gap-4">
            <h2 id="chats-stores" className="text-2xl">
              {t("stores")}
            </h2>
            <form role="search" className="flex max-w-xl items-end gap-2">
              <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                <Label htmlFor="chat-q">{t("search")}</Label>
                <Input id="chat-q" name="q" type="search" defaultValue={q} className="h-11" />
              </div>
              <Button type="submit" variant="outline" className="h-11">
                <Search aria-hidden />
                {t("find")}
              </Button>
            </form>
            {data.content.length === 0 ? (
              <p className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
                {q ? t("notFound") : t("empty")}
              </p>
            ) : (
              <ul className="flex flex-col gap-3">
                {data.content.map((c) => (
                  <li
                    key={c.storeId}
                    className="flex flex-col gap-4 rounded-lg border bg-card p-4 md:flex-row md:items-start md:justify-between lg:flex-col"
                  >
                    <div className="flex min-w-0 flex-1 flex-col gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-xl break-words">{c.storeName}</h3>
                        {c.storeStatus !== "APPROVED" && (
                          <Badge variant="outline">{ts(c.storeStatus)}</Badge>
                        )}
                      </div>
                      <p className="text-sm text-muted-foreground tabular-nums">
                        {t("last", { at: bakuDateTime(c.lastAt) })}
                      </p>
                      {c.lastText && <p className="line-clamp-2 break-words">{c.lastText}</p>}
                      <p className="text-sm">
                        {t("counts", { sent: c.sent, unfinished: c.unfinished })}
                      </p>
                      {c.stop && (c.stop.open.length > 0 || c.stop.question) && (
                        <div className="max-w-prose text-sm">
                          <StopCard stop={c.stop} brief />
                        </div>
                      )}
                    </div>
                    {/* Not prefetched: every opened chat is written to the audit log. */}
                    <Link
                      href={listHref(`/admin/chats/${c.storeId}`, { q, list: page })}
                      prefetch={false}
                      aria-label={t("openNamed", { store: c.storeName })}
                      className={buttonVariants({
                        size: "lg",
                        className: "h-11 shrink-0 self-start",
                      })}
                    >
                      {t("open")}
                      <ArrowRight aria-hidden />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            <Pager
              page={page}
              totalPages={data.totalPages}
              href={(p) => listHref("/admin/chats", { q, page: p, apart })}
              labels={labels(page, data.totalPages)}
            />
          </section>
        }
      >
        <p className="hidden rounded-lg border border-dashed p-10 text-center text-muted-foreground lg:block">
          {t("pick")}
        </p>
        <section aria-labelledby="chats-apart" className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <h2 id="chats-apart" className="text-2xl">
              {t("withoutStore")}
            </h2>
            <p className="text-sm text-muted-foreground">{t("withoutStoreText")}</p>
          </div>
          {without.content.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("withoutStoreEmpty")}</p>
          ) : (
            <ul className="divide-y rounded-lg border bg-card">
              {without.content.map((u) => (
                <li
                  key={u.userId}
                  className="flex flex-col gap-1 p-4 xl:flex-row xl:items-center xl:justify-between"
                >
                  <span className="font-medium break-words">{u.name}</span>
                  <span className="text-sm break-all text-muted-foreground tabular-nums">
                    {u.contact}
                  </span>
                  <span className="text-sm text-muted-foreground tabular-nums">
                    {t("joined", { at: bakuDateTime(u.createdAt) })}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <Pager
            page={apart}
            totalPages={without.totalPages}
            href={(p) => listHref("/admin/chats", { q, page, apart: p })}
            labels={labels(apart, without.totalPages)}
          />
        </section>
      </ListAndChat>
    </IntlProvider>
  );
}

/** Which sellers wrote in the product chat, the last one first (#632). */
export default function Page({ searchParams }: PageProps<"/[locale]/admin/chats">) {
  return (
    <AdminPage page="chats">
      <Chats searchParams={searchParams} />
    </AdminPage>
  );
}

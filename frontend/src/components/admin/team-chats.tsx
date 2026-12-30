import { ArrowRight, Search } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { first } from "@/components/admin/admin-page";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { listHref, Pager, pageParam } from "@/components/ui/pager";
import { Link } from "@/i18n/navigation";
import { searchParam } from "@/lib/admin/filter";
import { adminContext } from "@/lib/admin/server";
import { bakuDateTime } from "@/lib/merchant/intake";

type SearchParams = Record<string, string | string[] | undefined>;

const SIDES = ["", "stores", "customers"] as const;

/** Conversations with the team (#641), those without an answer first. */
export async function TeamChats({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const [{ api }, sp, t, tc] = await Promise.all([
    adminContext(),
    searchParams,
    getTranslations("Admin.chats.team"),
    getTranslations("Admin.chats"),
  ]);
  const q = searchParam(first(sp.q));
  const page = pageParam(sp.page);
  const side = SIDES.find((s) => s === first(sp.from)) ?? "";
  const { waiting, chats } = await api.teamChats({
    q,
    page,
    stores: side === "" ? undefined : side === "stores",
  });

  return (
    <section aria-labelledby="team-chats" className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 id="team-chats" className="text-2xl">
          {t("title")}
        </h2>
        <p className="text-sm text-muted-foreground">{t("waiting", { count: waiting })}</p>
      </div>
      <nav aria-label={t("filter")} className="flex flex-wrap gap-2">
        {SIDES.map((s) => (
          <Link
            key={s}
            href={listHref("/admin/chats", { from: s, q })}
            prefetch={false}
            aria-current={s === side ? "page" : undefined}
            className={buttonVariants({
              variant: s === side ? "default" : "outline",
              className: "h-11",
            })}
          >
            {t(`from.${s || "all"}`)}
          </Link>
        ))}
      </nav>
      <form role="search" className="flex max-w-xl items-end gap-2">
        {side && <input type="hidden" name="from" value={side} />}
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <Label htmlFor="team-chat-q">{t("search")}</Label>
          <Input id="team-chat-q" name="q" type="search" defaultValue={q} className="h-11" />
        </div>
        <Button type="submit" variant="outline" className="h-11">
          <Search aria-hidden />
          {tc("find")}
        </Button>
      </form>
      {chats.content.length === 0 ? (
        <p className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
          {q || side ? tc("notFound") : t("empty")}
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {chats.content.map((c) => (
            <li
              key={c.id}
              className="flex flex-col gap-4 rounded-lg border bg-card p-4 lg:flex-row lg:items-start lg:justify-between"
            >
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-xl break-words">{c.name}</h3>
                  <Badge variant="outline">{t(`writer.${c.writer}`)}</Badge>
                  {c.waiting && <Badge variant="gold">{t("unanswered")}</Badge>}
                  {c.status === "CLOSED" && <Badge variant="outline">{t("closed")}</Badge>}
                </div>
                <p className="text-sm text-muted-foreground tabular-nums">
                  {tc("last", { at: bakuDateTime(c.lastAt) })}
                </p>
                <p className="line-clamp-2 break-words">
                  {c.lastFrom === "TEAM" && (
                    <span className="text-muted-foreground">{t("we")} </span>
                  )}
                  {c.lastText}
                </p>
              </div>
              {/* Not prefetched: every opened conversation is written to the audit log. */}
              <Link
                href={`/admin/chats/team/${c.id}`}
                prefetch={false}
                aria-label={t("openNamed", { name: c.name })}
                className={buttonVariants({ size: "lg", className: "shrink-0 self-start" })}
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
        totalPages={chats.totalPages}
        href={(p) => listHref("/admin/chats", { from: side, q, page: p })}
        labels={{
          pagination: tc("pagination"),
          prev: tc("prev"),
          next: tc("next"),
          page: tc("page", { page: page + 1, total: chats.totalPages }),
        }}
      />
    </section>
  );
}

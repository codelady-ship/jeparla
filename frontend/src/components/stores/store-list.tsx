import { Search, Store, Wrench } from "lucide-react";
import { getLocale, getMessages, getTranslations } from "next-intl/server";
import { FilterForm } from "@/components/catalog/filter-form";
import { Reveal } from "@/components/motion/reveal";
import { IntlProvider } from "@/components/i18n/intl-provider";
import { JsonLd } from "@/components/seo/json-ld";
import { itemList } from "@/lib/seo/json-ld";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { api } from "@/lib/api";
import type { SearchParams } from "@/lib/catalog/filters";
import { normalizeNear } from "@/lib/geo/near";
import { offersService, parseService, REPAIR_PATH } from "@/lib/stores/services";
import { asStoreSummary, sampleStoresFor } from "@/lib/samples/catalog";
import { preparedStores } from "@/lib/samples/server";
import { JewelerCard } from "./jeweler-card";
import { NearMeButton } from "./near-me-button";
import { StoreCard } from "./store-card";

const field =
  "h-10 pointer-coarse:h-11 rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50";

/**
 * The store list with its filters. `repairPage`: the "find a jeweler" page (#401), the same list
 * with the repair filter always on.
 */
export async function StoreList({
  searchParams,
  repairPage = false,
}: {
  searchParams: Promise<SearchParams>;
  repairPage?: boolean;
}) {
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) =>
    (Array.isArray(v) ? v[0] : v)?.trim() || undefined;
  const q = one(sp.q)?.slice(0, 80);
  const city = one(sp.city)?.slice(0, 60);
  const near = normalizeNear(one(sp.near)) ?? undefined;
  const service = repairPage ? "repair" : parseService(one(sp.service));
  const filter = service && ({ repair: "REPAIR", buy: "BUY", make: "MAKE" } as const)[service];
  const path = repairPage ? REPAIR_PATH : "/stores";
  const [t, locale, messages, every, found, prepared] = await Promise.all([
    getTranslations("Stores"),
    getLocale(),
    getMessages(),
    api.listStores(),
    api.listStores({ q, city, near, service: filter }),
    repairPage ? [] : preparedStores("request"),
  ]);
  // Checked here as well: an API without this filter yet would answer with every store.
  const offering = filter ? every.filter((s) => offersService(s, filter)) : every;
  const joined = filter ? found.filter((s) => offersService(s, filter)) : found;
  const all = repairPage ? offering : every;
  const none = service && offering.length === 0 ? service : null;
  const stores = [
    ...joined,
    ...sampleStoresFor(prepared, { q, city, service }).map(asStoreSummary),
  ];
  // Who buys gold is asked by the store's own number, which is on its page, not in the list (#443).
  const numbers =
    service === "buy"
      ? new Map(
          await Promise.all(
            joined.map(async ({ slug }) => {
              const store = await api.getStore(slug).catch(() => null);
              return [slug, store?.whatsapp] as const;
            }),
          ),
        )
      : undefined;
  const cities = [...new Set([...all, ...prepared].flatMap((s) => s.city ?? []))].sort((a, b) =>
    a.localeCompare(b, locale),
  );

  return (
    <div className="flex flex-col gap-6">
      <JsonLd
        data={[
          itemList(
            repairPage ? t("repairPage.title") : t("title"),
            // Pages of stores that have not joined are not indexed (#646).
            joined.map((s) => ({ name: s.name, path: `/${locale}/stores/${s.slug}` })),
          ),
        ]}
      />
      {/* Choosing a city lists its stores at once: one step fewer than "choose, then Search" (#176). */}
      <FilterForm
        action={path}
        applied={new URLSearchParams({
          ...(q && { q }),
          ...(city && { city }),
          ...(service && !repairPage && { service }),
        }).toString()}
        auto="select"
        className="flex flex-col gap-3 sm:flex-row sm:items-end"
      >
        {near && <input type="hidden" name="near" value={near} />}
        <label className="flex flex-1 flex-col gap-1 text-sm">
          {t("searchLabel")}
          <span className="relative">
            <Search
              aria-hidden
              className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <input type="search" name="q" defaultValue={q} className={`${field} w-full pl-9`} />
          </span>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          {t("city")}
          <select name="city" defaultValue={city ?? ""} className={field}>
            <option value="">{t("allCities")}</option>
            {cities.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
        {!repairPage && (
          <label className="flex flex-col gap-1 text-sm">
            {t("service.label")}
            <select name="service" defaultValue={service ?? ""} className={field}>
              <option value="">{t("service.any")}</option>
              <option value="repair">{t("service.repair")}</option>
              <option value="make">{t("service.make")}</option>
              <option value="buy">{t("service.buy")}</option>
            </select>
          </label>
        )}
        <Button type="submit" className="h-10 pointer-coarse:h-11">
          {t("search")}
        </Button>
      </FilterForm>

      {/* A Client Component: only the near* labels go to the browser (the layout sends none). */}
      <IntlProvider
        locale={locale as Locale}
        messages={{
          Stores: Object.fromEntries(
            Object.entries(messages.Stores).filter(([k]) => k.startsWith("near")),
          ),
        }}
      >
        <NearMeButton
          path={path}
          q={q}
          city={city}
          service={repairPage ? undefined : service}
          near={near}
        />
      </IntlProvider>

      {!repairPage && (
        <Link
          href={REPAIR_PATH}
          prefetch={false}
          className="touch-target relative flex items-center gap-2 self-start link-underline text-sm font-medium"
        >
          <Wrench aria-hidden className="size-4 text-gold-text" />
          {t("repairPage.link")}
        </Link>
      )}

      <p className="text-sm text-muted-foreground" aria-live="polite">
        {t("count", { count: stores.length })}
      </p>

      {stores.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed px-6 py-16 text-center">
          <Store aria-hidden className="size-8 text-muted-foreground" />
          <h2 className="text-xl">{none ? t(`service.none.${none}`) : t("emptyTitle")}</h2>
          <p className="max-w-md text-sm text-muted-foreground">
            {none ? t("service.noneText") : t("emptyText")}
          </p>
          {repairPage && !none && (
            <Link
              href={REPAIR_PATH}
              className="touch-target relative link-underline text-sm font-medium"
            >
              {t("repairPage.showAll")}
            </Link>
          )}
          <Link href="/stores" className="touch-target relative link-underline text-sm font-medium">
            {t("showAll")}
          </Link>
          {none && (
            <Link
              href="/merchant/profile"
              prefetch={false}
              className="touch-target relative link-underline text-sm font-medium"
            >
              {t("service.sellerLink")}
            </Link>
          )}
        </div>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {stores.map((s, i) =>
            service ? (
              <li key={s.slug}>
                <JewelerCard store={s} sellTo={numbers && (numbers.get(s.slug) ?? null)} />
              </li>
            ) : i < 6 ? (
              <li key={s.slug}>
                <StoreCard store={s} />
              </li>
            ) : (
              <Reveal key={s.slug} as="li" index={i % 3}>
                <StoreCard store={s} />
              </Reveal>
            ),
          )}
        </ul>
      )}
    </div>
  );
}

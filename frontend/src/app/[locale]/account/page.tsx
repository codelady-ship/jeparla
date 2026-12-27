import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { locale as rootLocale } from "next/root-params";
import { hasLocale } from "next-intl";
import { getMessages, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { ChangePassword } from "@/components/auth/change-password";
import { DeleteAccount } from "@/components/auth/delete-account";
import { IntlProvider } from "@/components/i18n/intl-provider";
import { ReadAllButton } from "@/components/merchant/read-all-button";
import { NotificationItems } from "@/components/notifications/notification-items";
import { NotificationPager } from "@/components/notifications/notification-pager";
import { PriceAlertsManager } from "@/components/price-alerts/price-alerts-manager";
import { MyPromoCard } from "@/components/promo/my-promo";
import { PromoIntl } from "@/components/promo/promo-intl";
import { pageParam } from "@/components/ui/pager";
import { Skeleton } from "@/components/ui/skeleton";
import { alternates } from "@/i18n/alternates";
import { routing } from "@/i18n/routing";
import { USING_MOCK } from "@/lib/api";
import { notifications } from "@/lib/api/account";
import { myPromo } from "@/lib/api/promo";
import { readSession } from "@/lib/auth/server";

/** Private: nothing to index. */
export async function generateMetadata(): Promise<Metadata> {
  "use cache";
  const locale = await rootLocale();
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: "Account" });
  return {
    title: t("title"),
    description: t("description"),
    alternates: alternates(locale, "/account"),
    robots: { index: false, follow: true },
  };
}

type SP = PageProps<"/[locale]/account">["searchParams"];

async function Details({
  locale,
  searchParams,
}: {
  locale: (typeof routing.locales)[number];
  searchParams: SP;
}) {
  const session = await readSession();
  if (!session) redirect(`/${locale}/login?next=/account`);
  const [t, tp, m] = await Promise.all([
    getTranslations({ locale, namespace: "Account" }),
    getTranslations({ locale, namespace: "Promo.mine" }),
    getMessages({ locale }),
  ]);
  return (
    <div className="flex flex-col gap-6">
      <dl className="grid gap-x-6 gap-y-2 rounded-lg border p-5 text-sm sm:grid-cols-[auto_1fr]">
        <dt className="text-muted-foreground">{t("name")}</dt>
        <dd className="font-medium break-words">{session.name}</dd>
        <dt className="text-muted-foreground">{t("contact")}</dt>
        <dd className="font-medium break-words">{session.email}</dd>
      </dl>
      <IntlProvider
        locale={locale}
        messages={{
          Account: m.Account,
          PriceAlerts: { errors: m.PriceAlerts.errors },
          Product: { fashionBadge: m.Product.fashionBadge, metalLabel: m.Product.metalLabel },
        }}
      >
        <PriceAlertsManager />
      </IntlProvider>
      <section aria-labelledby="promo-title" className="flex flex-col gap-4">
        <h2 id="promo-title" className="text-2xl">
          {tp("title")}
        </h2>
        <Suspense fallback={<Skeleton className="h-40 w-full rounded-lg" />}>
          <Promo name={session.name} />
        </Suspense>
      </section>
      <section aria-labelledby="notifications-title" className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <h2 id="notifications-title" className="text-2xl">
            {t("notifications.title")}
          </h2>
          <p className="text-sm text-muted-foreground">{t("notifications.intro")}</p>
        </div>
        <Suspense fallback={<Skeleton className="h-32 w-full rounded-lg" />}>
          <Notifications searchParams={searchParams} />
        </Suspense>
      </section>
      <IntlProvider locale={locale} messages={{ PasswordChange: m.PasswordChange }}>
        <ChangePassword />
      </IntlProvider>
      <IntlProvider locale={locale} messages={{ Account: m.Account }}>
        <DeleteAccount />
      </IntlProvider>
    </div>
  );
}

/** The customer's promo code (#399); the rest of the page works without it. */
async function Promo({ name }: { name: string }) {
  const promo = await myPromo().catch(() => null);
  if (!promo) {
    const t = await getTranslations("Promo.errors");
    return <p className="text-sm text-muted-foreground">{t("unavailable")}</p>;
  }
  return (
    <PromoIntl>
      <MyPromoCard promo={promo} name={name} />
    </PromoIntl>
  );
}

/**
 * The signed-in user's notifications (#138), price drops and reached targets among them
 * (#359). The texts come from the backend; the sample data has none.
 */
async function Notifications({ searchParams }: { searchParams: SP }) {
  const [t, sp] = await Promise.all([getTranslations("Account.notifications"), searchParams]);
  if (USING_MOCK)
    return (
      <p className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
        {t("sampleOnly")}
      </p>
    );
  const page = await notifications(pageParam(sp.page)).catch(() => null);
  if (!page || page.totalElements === 0)
    return (
      <p className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
        {t("empty")}
      </p>
    );
  return (
    <div className="flex flex-col gap-4">
      {page.content.some((n) => !n.readAt) && <ReadAllButton label={t("readAll")} />}
      <NotificationItems items={page.content} labels={{ unread: t("unread"), open: t("open") }} />
      <NotificationPager data={page} path="/account" hash="notifications-title" />
    </div>
  );
}

/** The signed-in user's own account (#249): who is signed in, and self-service deletion. */
export default async function AccountPage({ searchParams }: PageProps<"/[locale]/account">) {
  const locale = await rootLocale();
  if (!hasLocale(routing.locales, locale)) return null;
  const t = await getTranslations({ locale, namespace: "Account" });
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-4 py-10 sm:py-16">
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl sm:text-4xl">{t("title")}</h1>
        <p className="text-muted-foreground">{t("intro")}</p>
      </div>
      <Suspense fallback={<Skeleton className="h-64 w-full rounded-lg" />}>
        <Details locale={locale} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

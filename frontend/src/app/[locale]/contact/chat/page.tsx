import type { Metadata } from "next";
import { locale as rootLocale } from "next/root-params";
import { hasLocale } from "next-intl";
import { getMessages, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { IntlProvider } from "@/components/i18n/intl-provider";
import { TeamChatSkeleton } from "@/components/team-chat/chat-skeleton";
import { teamChatMessages } from "@/components/team-chat/messages";
import { TeamChat } from "@/components/team-chat/team-chat";
import { routing } from "@/i18n/routing";
import { api } from "@/lib/api";

export async function generateMetadata(): Promise<Metadata> {
  "use cache";
  const locale = await rootLocale();
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: "TeamChat" });
  return {
    title: t("title"),
    description: t("description"),
    robots: { index: false, follow: true },
  };
}

type Props = PageProps<"/[locale]/contact/chat">;

async function Chat({ searchParams }: Pick<Props, "searchParams">) {
  const locale = await rootLocale();
  if (!hasLocale(routing.locales, locale)) return null;
  const { product: slug } = await searchParams;
  const product =
    typeof slug === "string" && slug.length <= 200
      ? await api.getProduct(slug).catch(() => null)
      : null;
  return (
    <IntlProvider locale={locale} messages={teamChatMessages(await getMessages({ locale }))}>
      <TeamChat
        backHref={product ? `/products/${product.slug}` : "/contact"}
        product={product && { slug: product.slug, name: product.name }}
      />
    </IntlProvider>
  );
}

/** Customers and guests write to the Jeparla team (#641). Its code loads only here. */
export default function TeamChatPage({ searchParams }: Props) {
  return (
    <Suspense fallback={<TeamChatSkeleton />}>
      <Chat searchParams={searchParams} />
    </Suspense>
  );
}

import { locale as rootLocale } from "next/root-params";
import { hasLocale } from "next-intl";
import { getMessages } from "next-intl/server";
import { Suspense } from "react";
import { IntlProvider } from "@/components/i18n/intl-provider";
import { merchantMetadata } from "@/components/merchant/merchant-shell";
import { TeamChatSkeleton } from "@/components/team-chat/chat-skeleton";
import { teamChatMessages } from "@/components/team-chat/messages";
import { TeamChat } from "@/components/team-chat/team-chat";
import { routing } from "@/i18n/routing";
import { merchantContext } from "@/lib/merchant/server";

export const generateMetadata = () => merchantMetadata("jeparla");

async function Chat() {
  const locale = await rootLocale();
  if (!hasLocale(routing.locales, locale)) return null;
  await merchantContext({ storeRequired: false });
  return (
    <IntlProvider locale={locale} messages={teamChatMessages(await getMessages({ locale }))}>
      <TeamChat backHref="/merchant" />
    </IntlProvider>
  );
}

/** The store writes to the Jeparla team (#641), apart from the product chat. */
export default function MerchantTeamChatPage() {
  return (
    <Suspense fallback={<TeamChatSkeleton />}>
      <Chat />
    </Suspense>
  );
}

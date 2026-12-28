import type { Metadata } from "next";
import { locale as rootLocale } from "next/root-params";
import { hasLocale } from "next-intl";
import { getMessages, getTranslations } from "next-intl/server";
import { chatMessages } from "@/components/chat/chat-messages";
import { SignupChat } from "@/components/chat/signup-chat";
import { chatViewport } from "@/components/chat/viewport";
import { IntlProvider } from "@/components/i18n/intl-provider";
import { routing } from "@/i18n/routing";

export const viewport = chatViewport;

/** The same sign-up as /sell in another shape: search engines keep the page with the explanation. */
export async function generateMetadata(): Promise<Metadata> {
  "use cache";
  const locale = await rootLocale();
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: "Chat" });
  return { title: t("signupTitle"), robots: { index: false, follow: true } };
}

/** Seller sign-up as a chat (#611). */
export default async function SellChatPage() {
  const locale = await rootLocale();
  if (!hasLocale(routing.locales, locale)) return null;
  const messages = await getMessages({ locale });
  return (
    <IntlProvider locale={locale} messages={chatMessages(messages)}>
      <SignupChat />
    </IntlProvider>
  );
}

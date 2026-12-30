import type { Metadata, Viewport } from "next";
import { Cormorant } from "next/font/google";
import localFont from "next/font/local";
import { notFound } from "next/navigation";
import { locale as rootLocale } from "next/root-params";
import { hasLocale } from "next-intl";
import { getMessages, getTranslations } from "next-intl/server";
import { ViewTransition } from "react";
import { resendLabels } from "@/components/auth/auth-page";
import { VerifyEmailBanner } from "@/components/auth/verify-email-banner";
import { IntlProvider } from "@/components/i18n/intl-provider";
import { NoticeRegion } from "@/components/feedback/notice-region";
import { ScrollReveal } from "@/components/motion/scroll-reveal";
import { InstallPrompt } from "@/components/pwa/install-prompt";
import { ServiceWorker } from "@/components/pwa/service-worker";
import { CompareTray } from "@/components/saved/compare-tray";
import { SampleDataBanner } from "@/components/layout/sample-data-banner";
import { TopBar } from "@/components/layout/top-bar";
import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";
import { ThemeProvider } from "@/components/theme/theme-provider";
import { alternates, SITE_URL } from "@/i18n/alternates";
import { PAGE_TRANSITION } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import colors from "@/lib/brand-colors.json";
import { DEFAULT_OG_IMAGE } from "@/lib/seo/open-graph";
import "../globals.css";

// Headings: Cormorant, a variable editorial serif, so one file per unicode subset
// (Latin Extended covers Azerbaijani, plus Cyrillic). Body text uses the system font:
// the font budget is two files per page (lighthouserc.cjs), and a second web font
// cost mobile performance. Prices fall back to the system font for the manat sign.
const cormorant = Cormorant({
  variable: "--font-cormorant",
  subsets: ["latin", "latin-ext", "cyrillic"],
  display: "swap",
  // No preload: it would fetch every subset (Cyrillic on az pages too). The browser
  // downloads only the subsets a page uses, so each page stays at two font files.
  preload: false,
});

// The same letters Ğ İ Ş Ə (and lower case) in a file of 3 KB. Google's Latin Extended file has them among 300
// others and weighs 30 KB, on every Azerbaijani page (#697); it now loads only for a letter that is not here.
// Made with: pyftsubset <that file> --unicodes=<the range below> --flavor=woff2 --layout-features='*'
const cormorantAz = localFont({
  src: "../../fonts/cormorant-az.woff2",
  variable: "--font-cormorant-az",
  weight: "300 700",
  display: "swap",
  preload: false,
  // Its fallback would come before the main file in the list of families.
  adjustFontFallback: false,
  declarations: [{ prop: "unicode-range", value: "U+11E-11F, U+130, U+15E-15F, U+18F, U+259" }],
});

/** Sets <html data-motion>: scripts run, so scroll reveals may hide content until seen. */
const MOTION_MARK = "document.documentElement.dataset.motion=''";

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

// Browser chrome (Android address bar, installed app title bar) matches the page.
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: colors.light.bg },
    { media: "(prefers-color-scheme: dark)", color: colors.dark.bg },
  ],
};

/**
 * metadataBase is added outside the cached part (#319): a "use cache" result is serialized
 * like props for Client Components, and a URL object cannot be ("Only plain objects can be
 * passed to Client Components").
 */
export async function generateMetadata(): Promise<Metadata> {
  return { metadataBase: new URL(SITE_URL), ...(await siteMetadata()) };
}

async function siteMetadata(): Promise<Metadata> {
  "use cache";
  const locale = await rootLocale();
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: "Metadata" });
  return {
    title: { default: t("title"), template: "%s | Jeparla" },
    description: t("description"),
    alternates: alternates(locale),
    // No og:url here: a page without its own Open Graph must not claim to be the home page.
    openGraph: { siteName: "Jeparla", locale, type: "website", images: [DEFAULT_OG_IMAGE] },
    twitter: { card: "summary_large_image" },
    applicationName: "Jeparla",
    // The installable app in this page's language (start URL, shortcuts).
    manifest: `/${locale}/manifest.webmanifest`,
    appleWebApp: { capable: true, title: "Jeparla", statusBarStyle: "default" },
    // Search Console / Bing Webmaster ownership tokens, set in the host env when ready.
    verification: {
      ...(process.env.GOOGLE_SITE_VERIFICATION && { google: process.env.GOOGLE_SITE_VERIFICATION }),
      ...(process.env.BING_SITE_VERIFICATION && {
        other: { "msvalidate.01": process.env.BING_SITE_VERIFICATION },
      }),
    },
    // The site has its own light and dark themes; Dark Reader would invert them again
    // (and the cream hero video would no longer match the page).
    other: { "darkreader-lock": "true" },
  };
}

export default async function LocaleLayout({ children }: LayoutProps<"/[locale]">) {
  // Root param, not `params`: the pages below (e.g. the 404 page) stay prerenderable.
  const locale = await rootLocale();
  if (!hasLocale(routing.locales, locale)) notFound();
  const [messages, tc, tp, ta, resend] = await Promise.all([
    getMessages({ locale }),
    getTranslations({ locale, namespace: "Common" }),
    getTranslations({ locale, namespace: "Pwa" }),
    getTranslations({ locale, namespace: "Auth" }),
    resendLabels(locale),
  ]);
  // Only namespaces used by Client Components go to the browser (keeps JS small).
  const clientMessages = {
    Common: messages.Common,
    LocaleSwitcher: messages.LocaleSwitcher,
    Errors: messages.Errors,
  };

  return (
    <html
      lang={locale}
      className={`${cormorantAz.variable} ${cormorant.variable} h-full antialiased`}
      // Smooth scrolling is for in-page anchors only; route changes jump (Next 16 opt-in).
      data-scroll-behavior="smooth"
      suppressHydrationWarning
    >
      <body className="flex min-h-full flex-col">
        {/* Runs before anything below it is painted: marks that scripts work, and only
            then may the scroll reveal styles hide content until it scrolls in (#287). */}
        <script dangerouslySetInnerHTML={{ __html: MOTION_MARK }} />
        <IntlProvider locale={locale} messages={clientMessages}>
          <ThemeProvider>
            <SampleDataBanner locale={locale} />
            <TopBar />
            <SiteHeader />
            <VerifyEmailBanner
              text={ta("verifyBanner.text")}
              detail={ta("verifyBanner.detail")}
              resend={resend}
            />
            {/* In-app navigations cross-fade the page body; header and footer stay put.
                Only the PAGE_TRANSITION type: streamed first-load reveals do not animate. */}
            <ViewTransition update={{ [PAGE_TRANSITION]: "auto", default: "none" }}>
              <main id="main" tabIndex={-1} className="flex flex-1 flex-col outline-none">
                {children}
              </main>
            </ViewTransition>
            <SiteFooter />
            <CompareTray label={tc("compare")} />
            <NoticeRegion closeLabel={tc("close")} />
            <ScrollReveal />
            <InstallPrompt
              labels={{
                title: {
                  phone: tp("installTitle"),
                  tablet: tp("installTitleTablet"),
                  desktop: tp("installTitleDesktop"),
                },
                text: {
                  phone: tp("installText"),
                  tablet: tp("installTextTablet"),
                  desktop: tp("installTextDesktop"),
                },
                install: {
                  phone: tp("install"),
                  tablet: tp("install"),
                  desktop: tp("installDesktop"),
                },
                notNow: tp("notNow"),
                iosText: tp("iosText"),
                iosStep1: tp("iosStep1"),
                iosStep2: tp("iosStep2"),
                gotIt: tp("gotIt"),
              }}
            />
            <ServiceWorker />
          </ThemeProvider>
        </IntlProvider>
      </body>
    </html>
  );
}

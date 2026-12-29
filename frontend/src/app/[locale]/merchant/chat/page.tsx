import { locale as rootLocale } from "next/root-params";
import { hasLocale } from "next-intl";
import { getMessages, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { chatMessages } from "@/components/chat/chat-messages";
import { ProductChat } from "@/components/chat/product-chat";
import { SignupChat } from "@/components/chat/signup-chat";
import { chatViewport } from "@/components/chat/viewport";
import { IntlProvider } from "@/components/i18n/intl-provider";
import { merchantMetadata } from "@/components/merchant/merchant-shell";
import { Skeleton } from "@/components/ui/skeleton";
import { routing } from "@/i18n/routing";
import { api as publicApi, USING_MOCK } from "@/lib/api";
import { aiStudioApi, NOT_CONFIGURED } from "@/lib/api/ai";
import { allDrafts } from "@/lib/api/drafts";
import { chatOptions } from "@/lib/merchant/chat/options";
import { catalogNews, restorable } from "@/lib/merchant/chat/product";
import { hasNoStore, merchantContext } from "@/lib/merchant/server";
import { normalizePhone } from "@/lib/seller/schemas";

export const viewport = chatViewport;

export const generateMetadata = () => merchantMetadata("chat");

async function Chat() {
  const locale = await rootLocale();
  if (!hasLocale(routing.locales, locale)) return null;
  const context = await merchantContext({ storeRequired: false });
  const messages = chatMessages(await getMessages({ locale }));
  if (await hasNoStore(context))
    return (
      <IntlProvider locale={locale} messages={messages}>
        <SignupChat hasAccount phone={normalizePhone(context.session.email ?? "") ?? undefined} />
      </IntlProvider>
    );
  const { api, session } = context;
  const [store, rows, share, categories, finenesses, tm, drafts, ai, models] = await Promise.all([
    api.store(),
    api.products(),
    api.share().catch(() => null),
    publicApi.listCategories(),
    publicApi.listFinenesses(),
    getTranslations("Product.material"),
    // The sample data keeps no drafts: null, so the chat does not take its photos for deleted.
    USING_MOCK ? null : allDrafts().catch(() => null),
    aiStudioApi(session)
      .status()
      .catch(() => NOT_CONFIGURED),
    aiStudioApi(session)
      .storeModels()
      .catch(() => []),
  ]);
  const options = chatOptions(store.sellerKind ?? "PRECIOUS", categories, finenesses, locale, tm);
  return (
    <IntlProvider locale={locale} messages={messages}>
      {/* Another store in the same tab is another chat. */}
      <ProductChat
        key={store.id}
        store={{
          id: store.id,
          name: store.name,
          note: store.statusNote ?? null,
          videoSharing: store.videoSharing ?? null,
        }}
        documentsNeeded={store.documentsStatus === "NONE" && options.sellerKind !== "FASHION"}
        options={options}
        drafts={drafts && restorable(drafts)}
        draftUrls={Object.fromEntries(
          (drafts ?? []).flatMap((d) => (d.imageUrl ? [[d.id, d.imageUrl]] : [])),
        )}
        news={catalogNews(store, rows)}
        returned={rows
          .filter((r) => r.status === "RETURNED")
          .map((r) => ({ id: r.id, name: r.name[locale], note: r.reviewNote }))}
        shareUrl={share?.active ? share.url : null}
        media={{
          onModel: ai.configured && ai.autoTryOn === true && models.length > 0,
          studio: ai.studioLook,
        }}
      />
    </IntlProvider>
  );
}

function ChatSkeleton() {
  return (
    <div
      data-chat-page=""
      aria-busy="true"
      className="fixed inset-0 z-50 flex flex-col bg-background"
    >
      <div className="h-14 border-b bg-card" />
      <div className="mx-auto flex min-h-0 w-full flex-1 lg:max-w-7xl xl:border-x">
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex-1 bg-muted/60">
            <div className="mx-auto flex h-full w-full max-w-3xl flex-col justify-end px-3 py-4 sm:px-4 md:justify-start md:py-6">
              <Skeleton className="h-20 w-3/4 rounded-2xl" />
            </div>
          </div>
          <div className="h-15 border-t bg-card md:h-17" />
        </div>
        <div className="hidden w-80 shrink-0 border-l bg-card lg:block xl:w-96" />
      </div>
    </div>
  );
}

/** Products by chat (#611); a seller without a store opens it here first. */
export default function MerchantChatPage() {
  return (
    <Suspense fallback={<ChatSkeleton />}>
      <Chat />
    </Suspense>
  );
}

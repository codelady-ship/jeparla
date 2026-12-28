import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { ChangePassword } from "@/components/auth/change-password";
import { MerchantIntl, merchantMetadata, StatusBadge } from "@/components/merchant/merchant-shell";
import { ProfileForm } from "@/components/merchant/profile-form";
import { StoreModelsCard } from "@/components/merchant/store-models-card";
import { Skeleton } from "@/components/ui/skeleton";
import { aiStudioApi } from "@/lib/api/ai";
import { instagramField } from "@/lib/merchant/posts";
import { merchantContext } from "@/lib/merchant/server";
import { modelChoice } from "@/types/ai";

export const generateMetadata = () => merchantMetadata("profile");

async function Profile() {
  const { session, api } = await merchantContext();
  const [store, t, models] = await Promise.all([
    api.store(),
    getTranslations("Merchant.profile"),
    storeModelChoices(session),
  ]);
  const verified = store.sellerStatus === "VERIFIED";
  return (
    <div className="flex flex-col gap-6">
      <p className="flex items-center gap-2 text-sm">
        <span className="text-muted-foreground">{t("status")}:</span>
        <StatusBadge
          status={
            verified ? "APPROVED" : store.sellerStatus === "REJECTED" ? "RETURNED" : "IN_REVIEW"
          }
          label={t(`sellerStatus.${store.sellerStatus}`)}
        />
      </p>
      <MerchantIntl>
        <ProfileForm
          initial={{
            name: store.name,
            whatsapp: store.whatsapp,
            city: store.city,
            address: store.address,
            social: store.social,
            instagram: instagramField(store.instagram),
            description: store.description,
            openingHours: store.openingHours,
            mapLink: "",
            sellerKind: store.sellerKind ?? "PRECIOUS",
            splitLaborMarkup: store.splitLaborMarkup ?? false,
            services: store.services ?? [],
            returnPolicy: store.returnPolicy ?? "",
            legalName: store.legalName ?? "",
            taxId: store.taxId ?? "",
            jewelerServices: store.jewelerServices,
            contactName: store.contactName ?? "",
            branches: store.branches ?? [],
            madeToOrder: {
              offered: store.madeToOrder?.offered ?? null,
              days: store.madeToOrder?.days ?? null,
            },
          }}
          geo={store.geo ?? null}
        />
        {models && (
          <div className="mt-6">
            <StoreModelsCard models={models.offered} initial={models.picked} />
          </div>
        )}
        <div className="mt-6">
          <ChangePassword />
        </div>
      </MerchantIntl>
    </div>
  );
}

/**
 * The library and the store's own models (#496); null while the library is empty or unreachable,
 * and then the card is left out. Shown without an AI provider too (#582): the team then prepares
 * the photos on the models picked here.
 */
async function storeModelChoices(session: Parameters<typeof aiStudioApi>[0]) {
  const ai = aiStudioApi(session);
  const [offered, picked] = await Promise.all([
    ai.models().catch(() => []),
    ai.storeModels().catch(() => []),
  ]);
  return offered.length > 0
    ? { offered: offered.map(modelChoice), picked: picked.map((m) => m.id) }
    : null;
}

export default async function MerchantProfilePage() {
  const t = await getTranslations("Merchant.profile");
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-3xl">{t("title")}</h1>
        <p className="text-muted-foreground">{t("intro")}</p>
      </div>
      <Suspense fallback={<Skeleton className="h-[40rem] w-full rounded-lg" />}>
        <Profile />
      </Suspense>
    </div>
  );
}

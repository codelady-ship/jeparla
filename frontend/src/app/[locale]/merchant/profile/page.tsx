import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { ChangePassword } from "@/components/auth/change-password";
import { MerchantIntl, merchantMetadata, StatusBadge } from "@/components/merchant/merchant-shell";
import { ProfileForm } from "@/components/merchant/profile-form";
import { Skeleton } from "@/components/ui/skeleton";
import { instagramField } from "@/lib/merchant/posts";
import { merchantContext } from "@/lib/merchant/server";

export const generateMetadata = () => merchantMetadata("profile");

async function Profile() {
  const { api } = await merchantContext();
  const [store, t] = await Promise.all([api.store(), getTranslations("Merchant.profile")]);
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
        <div className="mt-6">
          <ChangePassword />
        </div>
      </MerchantIntl>
    </div>
  );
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

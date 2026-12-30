import { ArrowLeft } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { AdminPage } from "@/components/admin/admin-page";
import { AdminIntl, adminMetadata } from "@/components/admin/admin-shell";
import { IntakePhotosDone } from "@/components/admin/intake-photos-done";
import { IntakeTime } from "@/components/admin/intake-time";
import { StudioPhoto } from "@/components/admin/studio-photo";
import { ProductSummary } from "@/components/merchant/product-summary";
import { StatusBadge } from "@/components/merchant/status-badge";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { api as publicApi } from "@/lib/api";
import { adminContext } from "@/lib/admin/server";
import { bakuDateTime } from "@/lib/merchant/intake";

// Private: one sample id prerenders the static shell, as on the cabinet's product pages.
export function generateStaticParams() {
  return [{ storeId: "0" }];
}

export const generateMetadata = () => adminMetadata("intake");

type Params = PageProps<"/[locale]/admin/intake/[storeId]">["params"];

async function Uploads({ params }: { params: Params }) {
  const [{ api }, { storeId }] = await Promise.all([adminContext(), params]);
  const id = Number(storeId);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const [categories, finenesses, collections, t, ts, tc, tm, tv] = await Promise.all([
    publicApi.listCategories(),
    publicApi.listFinenesses(),
    publicApi.listCollections().catch(() => []),
    getTranslations("Admin.intake"),
    getTranslations("Admin.storeStatus"),
    getTranslations("Admin.checkStatus"),
    getTranslations("Merchant.status"),
    getTranslations("Admin.videoSharing"),
  ]);
  const detail = await api.intakeStore(id, categories);
  if (!detail) notFound();
  const { intake, products, singlePhotos } = detail;
  const q = encodeURIComponent(detail.storeName);
  const ready = detail.storeStatus === "APPROVED" && detail.sellerStatus === "VERIFIED";
  const outline = buttonVariants({ variant: "outline", size: "lg" });

  return (
    <div className="flex flex-col gap-8">
      <section className="flex flex-col gap-3 rounded-lg border bg-card p-4 sm:p-5">
        <h2 className="text-2xl break-words">{detail.storeName}</h2>
        {intake ? (
          <>
            <IntakeTime readyBy={intake.readyBy} now={new Date()} />
            <p className="text-sm">
              {t("photos", { count: intake.photos })}, {t("products", { count: intake.products })}
            </p>
            <p className="text-sm text-muted-foreground">
              {t("came", { at: bakuDateTime(intake.waitingSince) })}
            </p>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">{t("nothing")}</p>
        )}
        <p className="text-sm">
          {t("storeState", { status: ts(detail.storeStatus) })}
          {", "}
          {t("sellerState", { status: tc(detail.sellerStatus) })}
        </p>
        {detail.videoSharing !== undefined && (
          <p className="text-sm">{tv("line", { answer: tv(detail.videoSharing ?? "NONE") })}</p>
        )}
        {!ready && <p className="text-sm text-muted-foreground">{t("checkFirst")}</p>}
        <div className="flex flex-wrap gap-2">
          {!ready && (
            <>
              <Link href={`/admin/stores?q=${q}`} className={outline}>
                {t("toStore")}
              </Link>
              <Link href="/admin/verification" className={outline}>
                {t("toChecks")}
              </Link>
            </>
          )}
          <Link href={`/admin/products?q=${q}`} className={outline}>
            {t("toProducts")}
          </Link>
        </div>
      </section>

      {products.length > 0 && (
        <section aria-labelledby="intake-products" className="flex flex-col gap-4">
          <h2 id="intake-products" className="text-2xl">
            {t("productsTitle")}
          </h2>
          {intake && intake.products > products.length && (
            <p className="text-sm text-muted-foreground">
              {t("firstOnly", { shown: products.length, total: intake.products })}
            </p>
          )}
          <ul className="flex flex-col gap-3">
            {products.map((p) => (
              <li key={p.id}>
                <details className="rounded-lg border bg-card">
                  <summary className="min-h-11 cursor-pointer rounded-lg p-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
                    <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1 align-middle">
                      <span className="min-w-0 font-medium break-words">{p.input.name}</span>
                      <StatusBadge status={p.status} label={tm(p.status)} />
                      <span className="text-sm text-muted-foreground">
                        {t("photos", { count: p.input.images.length })}
                      </span>
                    </span>
                  </summary>
                  <div className="border-t p-4">
                    <ProductSummary product={p} names={{ categories, finenesses, collections }} />
                    <AdminIntl>
                      <StudioPhoto productId={p.id} name={p.input.name} />
                    </AdminIntl>
                  </div>
                </details>
              </li>
            ))}
          </ul>
        </section>
      )}

      {singlePhotos.length > 0 && (
        <section aria-labelledby="intake-photos" className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <h2 id="intake-photos" className="text-2xl">
              {t("singleTitle")}
            </h2>
            <p className="text-sm text-muted-foreground">{t("singleText")}</p>
            {intake && intake.singlePhotos > singlePhotos.length && (
              <p className="text-sm text-muted-foreground">
                {t("firstOnly", { shown: singlePhotos.length, total: intake.singlePhotos })}
              </p>
            )}
          </div>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {singlePhotos.map((d, i) => (
              <li key={d.id} className="flex flex-col gap-1 text-sm">
                <a
                  href={d.imageUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block overflow-hidden rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  {/* Private, short-lived link: not for the image optimizer or any cache. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={d.imageUrl}
                    alt={t("singleAlt", { store: detail.storeName, n: i + 1 })}
                    width={d.width}
                    height={d.height}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className="aspect-square w-full bg-muted object-contain"
                  />
                </a>
                {d.suggestedName && <span className="truncate">{d.suggestedName}</span>}
                <span className="text-muted-foreground">{bakuDateTime(d.createdAt)}</span>
              </li>
            ))}
          </ul>
          <AdminIntl>
            {/* Longest waiting first: everything that came until the last one shown is prepared. */}
            <IntakePhotosDone
              storeId={id}
              until={singlePhotos[singlePhotos.length - 1].createdAt}
            />
          </AdminIntl>
        </section>
      )}
    </div>
  );
}

/** The waiting uploads of one store (V79): its products as entered, photos without a product. */
export default async function Page({ params }: PageProps<"/[locale]/admin/intake/[storeId]">) {
  const t = await getTranslations("Admin.intake");
  return (
    <div className="flex flex-col gap-4">
      <Link
        href="/admin/intake"
        className="inline-flex min-h-11 items-center gap-2 self-start text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft aria-hidden className="size-4" />
        {t("back")}
      </Link>
      <AdminPage page="intake">
        <Uploads params={params} />
      </AdminPage>
    </div>
  );
}

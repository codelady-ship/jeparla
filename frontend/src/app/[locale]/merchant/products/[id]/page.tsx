import { ArrowLeft, Pencil } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { merchantMetadata, StatusBadge } from "@/components/merchant/merchant-shell";
import { ProductFormSkeleton } from "@/components/merchant/product-form-page";
import { ProductSummary } from "@/components/merchant/product-summary";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { api as publicApi } from "@/lib/api";
import {
  bakuDateTime,
  INTAKE_HOURS,
  intakePromised,
  isStoreChecking,
  readyBy,
  timeLeft,
} from "@/lib/merchant/intake";
import { merchantContext } from "@/lib/merchant/server";
import type { MerchantProduct } from "@/types/merchant";

// As on the edit page: one sample id prerenders the static shell, the rest renders on request.
export function generateStaticParams() {
  return [{ id: "0" }];
}

export const generateMetadata = () => merchantMetadata("viewProduct");

type Params = PageProps<"/[locale]/merchant/products/[id]">["params"];

/** What happens with the product now, in one or two sentences with the real times. */
async function State({ product, checking }: { product: MerchantProduct; checking: boolean }) {
  const t = await getTranslations("Merchant.view.state");
  const { status, submittedAt, reviewRequestedAt, publishedAt } = product;
  if (status === "IN_REVIEW") {
    if (!submittedAt || !intakePromised()) return <p>{t("inReview")}</p>;
    const until = readyBy(submittedAt);
    const times = {
      since: bakuDateTime(submittedAt),
      until: bakuDateTime(until),
      hours: INTAKE_HOURS,
    };
    const { overdue } = timeLeft(until, new Date());
    return <p>{overdue ? t("overdue", times) : t("waiting", times)}</p>;
  }
  if (status === "DRAFT") {
    if (reviewRequestedAt)
      return <p>{t("requested", { since: bakuDateTime(reviewRequestedAt) })}</p>;
    return <p>{checking ? t("draftChecking") : t("draft")}</p>;
  }
  if (status === "APPROVED")
    return <p>{publishedAt ? t("live", { since: bakuDateTime(publishedAt) }) : t("liveNow")}</p>;
  return (
    <>
      <p>{status === "RETURNED" ? t("returned") : t("inactive")}</p>
      {product.reviewNote && (
        <p>
          <span className="font-semibold">{t("note")}: </span>
          {product.reviewNote}
        </p>
      )}
    </>
  );
}

async function View({ params }: { params: Params }) {
  const { id } = await params;
  const { api } = await merchantContext();
  const productId = Number(id);
  if (!Number.isInteger(productId)) notFound();
  const [product, store, categories, finenesses, collections, t, ts] = await Promise.all([
    api.product(productId),
    api.store(),
    publicApi.listCategories(),
    publicApi.listFinenesses(),
    // Only the names of the occasion tags: without the list the row is left out.
    publicApi.listCollections().catch(() => []),
    getTranslations("Merchant.view"),
    getTranslations("Merchant.status"),
  ]);
  if (!product) notFound();

  return (
    <div className="flex flex-col gap-6">
      <Link
        href="/merchant/products"
        className="inline-flex min-h-11 items-center gap-2 self-start text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft aria-hidden className="size-4" />
        {t("back")}
      </Link>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 flex-col items-start gap-2">
          <h1 className="max-w-full text-3xl break-words">{product.input.name}</h1>
          <StatusBadge status={product.status} label={ts(product.status)} />
        </div>
        <Link
          href={`/merchant/products/${product.id}/edit`}
          className={buttonVariants({ size: "lg", className: "shrink-0 self-start" })}
        >
          <Pencil aria-hidden />
          {t("edit")}
        </Link>
      </div>
      <div className="flex flex-col gap-1 rounded-lg border bg-card p-4 text-sm">
        <State product={product} checking={isStoreChecking(store)} />
      </div>
      <h2 className="sr-only">{t("entered")}</h2>
      <ProductSummary product={product} names={{ categories, finenesses, collections }} />
      <section className="flex flex-col gap-2 rounded-lg bg-muted p-4 text-sm">
        <h2 className="font-sans text-base font-semibold">{t("rules.title")}</h2>
        <p>{t("rules.live")}</p>
        <p>{t("rules.review")}</p>
      </section>
    </div>
  );
}

/** One own product as the seller entered it (V79): photos, all details, status, edit button. */
export default function ProductViewPage({ params }: PageProps<"/[locale]/merchant/products/[id]">) {
  return (
    <Suspense fallback={<ProductFormSkeleton />}>
      <View params={params} />
    </Suspense>
  );
}

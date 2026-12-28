import { ArrowLeft } from "lucide-react";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { adminMetadata } from "@/components/admin/admin-shell";
import { SampleProductPage } from "@/components/samples/sample-product-page";
import { SampleStorePage } from "@/components/samples/sample-store-page";
import { Skeleton } from "@/components/ui/skeleton";
import { Link } from "@/i18n/navigation";
import { adminContext, readId } from "@/lib/admin/server";

// Private: one sample id lets the build prerender the static shell; the page itself reads the session.
export function generateStaticParams() {
  return [{ id: "0" }];
}

export const generateMetadata = () => adminMetadata("samples");

async function Preview({ params, searchParams }: PageProps<"/[locale]/admin/stores/samples/[id]">) {
  const { api } = await adminContext();
  const id = readId((await params).id);
  const sample = (await api.sampleStores()).find((s) => s.id === id);
  if (!sample) notFound();
  const store = sample.page;
  const { product: ref } = await searchParams;
  const product = store.products.find((p) => p.ref === ref);
  if (product) return <SampleProductPage item={{ store, product }} preview />;
  return (
    <SampleStorePage
      store={store}
      searchParams={searchParams}
      preview={{
        productHref: (r) => `/admin/stores/samples/${id}?product=${encodeURIComponent(r)}`,
      }}
    />
  );
}

/** The page as visitors will see it, before it is opened on the site (#646). */
export default async function Page({
  params,
  searchParams,
}: PageProps<"/[locale]/admin/stores/samples/[id]">) {
  const t = await getTranslations("Admin.samples");
  return (
    <div className="flex flex-col gap-4">
      <Link
        href="/admin/stores/samples"
        className="touch-target relative inline-flex items-center gap-1 self-start link-underline text-sm"
      >
        <ArrowLeft aria-hidden className="size-4" />
        {t("title")}
      </Link>
      <Suspense fallback={<Skeleton className="h-96 w-full rounded-lg" />}>
        <Preview params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

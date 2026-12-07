import { ExternalLink } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { MerchantIntl, merchantMetadata } from "@/components/merchant/merchant-shell";
import { PostGuide } from "@/components/merchant/post-guide";
import { PostsManager } from "@/components/merchant/posts-manager";
import { Skeleton } from "@/components/ui/skeleton";
import { Link } from "@/i18n/navigation";
import { merchantContext } from "@/lib/merchant/server";

export const generateMetadata = () => merchantMetadata("posts");

async function Posts() {
  const { api } = await merchantContext();
  const [store, posts, t] = await Promise.all([
    api.store(),
    api.posts(),
    getTranslations("Stores.tabs"),
  ]);
  return (
    <div className="flex flex-col gap-8">
      <Link
        href={`/stores/${store.slug}?tab=posts`}
        prefetch={false}
        className="flex items-center gap-1 self-start link-underline text-sm"
      >
        {t("posts")}
        <ExternalLink aria-hidden className="size-4" />
      </Link>
      <MerchantIntl>
        <PostGuide />
        <PostsManager initial={posts} />
      </MerchantIntl>
    </div>
  );
}

function PostsSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true">
      <Skeleton className="h-64 rounded-lg" />
      <Skeleton className="h-80 rounded-lg" />
    </div>
  );
}

/** Store posts (#349): the video guideline, the new post form and the seller's own posts. */
export default async function MerchantPostsPage() {
  const t = await getTranslations("Merchant.posts");
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-3xl">{t("title")}</h1>
        <p className="max-w-2xl text-muted-foreground">{t("intro")}</p>
      </div>
      <Suspense fallback={<PostsSkeleton />}>
        <Posts />
      </Suspense>
    </div>
  );
}

import { Images, TriangleAlert } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { StorePostGrid, type StorePostLabels } from "@/components/stores/store-post-grid";
import { Skeleton } from "@/components/ui/skeleton";
import { Link } from "@/i18n/navigation";
import { POST_MAX_PHOTOS } from "@/lib/merchant/posts";
import { POSTS_PAGE_SIZE, storeTabHref } from "@/lib/stores/tabs";
import type { Page, StorePost } from "@/types/api";

/** Posts of the store page (#349): the grid, or why there is none; "error" when loading failed. */
export async function StorePosts({
  slug,
  storeName,
  posts,
}: {
  slug: string;
  storeName: string;
  posts: Page<StorePost> | "error";
}) {
  const t = await getTranslations("Stores.posts");
  if (posts === "error") {
    return (
      <p
        role="alert"
        className="flex items-center gap-2 rounded-lg border border-dashed p-6 text-sm text-muted-foreground"
      >
        <TriangleAlert aria-hidden className="size-4 shrink-0" />
        {t("error")}
      </p>
    );
  }
  if (posts.content.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed px-6 py-16 text-center">
        <Images aria-hidden className="size-8 text-muted-foreground" />
        <h3 className="text-xl">{t("emptyTitle")}</h3>
        <p className="max-w-sm text-sm text-muted-foreground">{t("emptyText")}</p>
      </div>
    );
  }
  const labels: StorePostLabels = {
    store: storeName,
    video: t("video"),
    open: Object.fromEntries(
      posts.content.map((p, i) => [
        p.id,
        p.caption
          ? t("open", { caption: p.caption.slice(0, 80) })
          : t("openUntitled", { n: posts.page * posts.size + i + 1 }),
      ]),
    ),
    photos: Object.fromEntries(
      posts.content.map((p) => [p.id, t("photos", { count: p.media.length })]),
    ),
    photoAlt: Array.from({ length: POST_MAX_PHOTOS }, (_, i) =>
      t("photoAlt", { store: storeName, n: i + 1 }),
    ),
    videoLabel: t("videoLabel", { store: storeName }),
    prev: t("prev"),
    next: t("next"),
    ai: t("ai"),
    close: t("close"),
  };
  const link =
    "inline-flex h-10 items-center rounded-md border px-4 text-sm hover:bg-muted pointer-coarse:h-11";
  return (
    <div className="flex flex-col gap-6">
      <StorePostGrid posts={posts.content} labels={labels} />
      {posts.totalPages > 1 && (
        <nav aria-label={t("pagination")} className="flex justify-center gap-2">
          {posts.page > 0 && (
            <Link href={storeTabHref(slug, "posts", posts.page - 1)} rel="prev" className={link}>
              {t("newer")}
            </Link>
          )}
          {posts.page < posts.totalPages - 1 && (
            <Link href={storeTabHref(slug, "posts", posts.page + 1)} rel="next" className={link}>
              {t("older")}
            </Link>
          )}
        </nav>
      )}
    </div>
  );
}

export function StorePostsSkeleton({ label }: { label: string }) {
  return (
    <ul className="grid grid-cols-3 gap-1 sm:gap-2" aria-busy="true" aria-label={label}>
      {Array.from({ length: POSTS_PAGE_SIZE }, (_, i) => (
        <li key={i}>
          <Skeleton className="aspect-[3/4] w-full rounded-sm sm:rounded-md" />
        </li>
      ))}
    </ul>
  );
}

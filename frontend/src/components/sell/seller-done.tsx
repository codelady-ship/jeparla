"use client";

import { CircleCheck, CircleDashed, CircleMinus } from "lucide-react";
import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { buttonVariants } from "@/components/ui/button";
import { Link, useRouter } from "@/i18n/navigation";
import { sellerDraft, type SellerDraft } from "@/lib/seller/draft";
import { USING_MOCK } from "@/lib/api/mode";
import { cn } from "cn";
import type { DocMeta } from "@/lib/seller/schemas";
import { DocUpload } from "./doc-upload";
import type { ModelChoice } from "@/types/ai";
import { SellerDocs } from "./seller-docs";

const StoreModelsCard = dynamic(() =>
  import("@/components/merchant/store-models-card").then((m) => m.StoreModelsCard),
);

type Status = "pending" | "waiting" | "none";
const ICON = {
  pending: CircleDashed,
  waiting: CircleMinus,
  none: CircleMinus,
};

/** Last screen: congratulations, what happens next, and the honest check status. */
export function SellerDone({
  draft,
  cabinet,
  models,
}: {
  draft: SellerDraft;
  /** Shown on /merchant itself (#533). */
  cabinet: boolean;
  /** The AI model library (#582). */
  models: ModelChoice[];
}) {
  const router = useRouter();
  const t = useTranslations("Sell.done");
  const td = useTranslations("Sell.docs");
  const headingRef = useRef<HTMLHeadingElement>(null);
  // Chosen files live in memory only, never in the draft.
  const [docs, setDocs] = useState<DocMeta[]>([]);
  const [files, setFiles] = useState<Record<string, File>>({});
  const picked = docs.flatMap((d) => (files[d.id] ? [{ id: d.id, file: files[d.id] }] : []));

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  // Bijouterie stores need no documents (#128): no documents row and no reminder.
  const fashion = draft.store.sellerKind === "FASHION";
  const rows: { label: string; status: Status }[] = [
    { label: t("rows.seller"), status: "pending" },
    ...(fashion
      ? []
      : [
          {
            label: t("rows.documents"),
            status: (draft.docsSent > 0 ? "pending" : "waiting") as Status,
          },
        ]),
    { label: t("rows.product"), status: "none" },
  ];

  return (
    <section className="flex flex-col gap-6 rounded-lg border bg-card p-6 sm:p-10">
      <div className="flex flex-col items-center gap-3 text-center">
        <CircleCheck aria-hidden className="size-14 text-success" strokeWidth={1.5} />
        <h2 ref={headingRef} tabIndex={-1} className="text-3xl outline-none">
          {t("title")}
        </h2>
        <p className="max-w-lg text-muted-foreground">
          {t("text", { store: draft.store.storeName })}
        </p>
      </div>

      <div className="flex flex-col gap-2">
        <h3 className="text-lg">{t("statusTitle")}</h3>
        <ul className="divide-y rounded-lg border">
          {rows.map((r) => {
            const Icon = ICON[r.status];
            return (
              <li key={r.label} className="flex items-center justify-between gap-3 p-3 text-sm">
                <span>{r.label}</span>
                <span
                  className={cn(
                    "inline-flex items-center gap-1.5",
                    r.status === "pending" ? "text-gold-text" : "text-muted-foreground",
                  )}
                >
                  <Icon aria-hidden className="size-4" />
                  {t(`status.${r.status}`)}
                </span>
              </li>
            );
          })}
        </ul>
      </div>

      {!fashion && (
        <div className="flex flex-col gap-3">
          <h3 className="text-lg">{t("docs.add")}</h3>
          <p className="text-sm">{td("what")}</p>
          {draft.store.sellerKind === "MIXED" && (
            <p className="text-sm text-muted-foreground">{td("mixed")}</p>
          )}
          <DocUpload
            docs={docs}
            onChange={setDocs}
            onFile={(id, file) => setFiles((all) => ({ ...all, [id]: file }))}
          />
          <p className="text-xs text-muted-foreground">{td(USING_MOCK ? "demo" : "later")}</p>
          {/* The sample data has no server to send a document to. */}
          {!USING_MOCK && picked.length > 0 && (
            <SellerDocs
              docs={picked}
              onSent={(id) => {
                setDocs((all) => all.filter((d) => d.id !== id));
                sellerDraft.update((d) => ({ ...d, docsSent: d.docsSent + 1 }));
              }}
            />
          )}
        </div>
      )}

      {/* Only when the models picked at sign-up were not saved (#582). */}
      {models.length > 0 && draft.models.length > 0 && (
        <StoreModelsCard
          models={models}
          initial={draft.models.filter((id) => models.some((m) => m.id === id))}
          unsaved
          onSaved={() => sellerDraft.update((d) => ({ ...d, models: [] }))}
        />
      )}

      <div className="flex flex-col gap-2">
        <h3 className="text-lg">{t("nextTitle")}</h3>
        <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
          <li>{t("next.review")}</li>
          {!fashion && (draft.docsSent === 0 || docs.length > 0) && (
            <li>
              {t.rich("next.docs", {
                link: (chunks) => (
                  <Link href="/merchant/documents" className="link-underline font-medium">
                    {chunks}
                  </Link>
                ),
              })}
            </li>
          )}
          <li>{t("next.products")}</li>
          <li>{t("next.publish")}</li>
        </ol>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row">
        <Link href="/merchant/products/new" className={cn(buttonVariants({ size: "lg" }), "h-11")}>
          {t("addProduct")}
        </Link>
        <Link
          href="/merchant"
          onClick={cabinet ? () => router.refresh() : undefined}
          className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-11")}
        >
          {t("dashboard")}
        </Link>
      </div>
      {!cabinet && (
        <button
          type="button"
          onClick={() => sellerDraft.clear()}
          className="self-center text-xs text-muted-foreground underline-offset-2 hover:underline"
        >
          {t("startOver")}
        </button>
      )}
    </section>
  );
}

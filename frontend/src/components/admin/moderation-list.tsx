"use client";

import { CheckCheck, ExternalLink, Loader2, Sparkles, Video } from "lucide-react";
import Image from "next/image";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";
import { StatusBadge } from "@/components/merchant/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Link, useRouter } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { PRODUCT_ACTIONS } from "@/lib/admin/decisions";
import { PRODUCT_FILTERS, shortDate } from "@/lib/admin/filter";
import { sendJson } from "@/lib/merchant/client";
import { formatPrice } from "@/lib/money";
import { notices } from "@/lib/notice";
import type { Page, ProductStatus } from "@/types/api";
import type { ModerationItem } from "@/types/admin";
import { DecisionButtons } from "./decision-buttons";
import { EmptyFiltered, ListToolbar } from "./list-toolbar";
import { ListPager, useServerFilter, useServerRows } from "./server-list";
import { Note } from "./stores-list";

type Filter = (typeof PRODUCT_FILTERS)[number];

/** Product moderation: approve or return what sellers submit, take down live products. */
export function ModerationList({
  data,
  initialQuery,
  initialStatus,
}: {
  /** The page the API found for the filters. */
  data: Page<ModerationItem>;
  initialQuery: string;
  initialStatus: Filter;
}) {
  const t = useTranslations("Admin");
  const ts = useTranslations("Merchant.status");
  const locale = useLocale() as Locale;
  const [rows, setRows] = useServerRows(data.content);
  // Bulk approval (#505): the admin picks products in review and approves them in one go.
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [confirming, setConfirming] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [failed, setFailed] = useState<{ id: number; name: string }[]>([]);
  // Focus follows the bulk controls (#510): to "Yes" when the question opens, back to the
  // approve button when it closes or the approval ends.
  const approveRef = useRef<HTMLButtonElement>(null);
  const yesRef = useRef<HTMLButtonElement>(null);
  const backToApprove = useRef(false);
  const questionId = useId();
  useEffect(() => {
    if (confirming) yesRef.current?.focus();
    else if (!bulkBusy && backToApprove.current) {
      backToApprove.current = false;
      approveRef.current?.focus();
    }
  }, [confirming, bulkBusy]);
  const router = useRouter();
  const filter = useServerFilter<Filter>(initialQuery, initialStatus, "IN_REVIEW");
  // A product that was just decided leaves the list of its old status.
  const shown = rows.filter((r) => initialStatus === "ALL" || r.status === initialStatus);
  const total = data.totalElements - (rows.length - shown.length);
  // Everything on this page is decided and more waits on the next one: ask for it.
  const pageDone = rows.length > 0 && shown.length === 0 && total > 0 && !bulkBusy;
  useEffect(() => {
    if (pageDone) router.refresh();
  }, [pageDone, router]);

  const reviewable = shown.filter((r) => r.status === "IN_REVIEW");
  const chosen = reviewable.filter((r) => picked.has(r.id));
  const allPicked = reviewable.length > 0 && chosen.length === reviewable.length;

  function toggle(id: number) {
    setConfirming(false);
    setPicked((now) => {
      const next = new Set(now);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    setConfirming(false);
    setPicked(allPicked ? new Set() : new Set(reviewable.map((r) => r.id)));
  }

  /**
   * One request per product, one after another: each still goes through every check of the API
   * (store approved, declaration, certificate) and is audited and notified on its own.
   */
  async function approvePicked() {
    setBulkBusy(true);
    setConfirming(false);
    backToApprove.current = true;
    const ok: number[] = [];
    const bad: { id: number; name: string }[] = [];
    for (const row of chosen) {
      const result = await sendJson<{ status: ProductStatus; note: string | null }>(
        "PATCH",
        `/api/admin/products/${row.id}`,
        { action: "approve" },
      );
      if (result.ok) ok.push(row.id);
      else bad.push({ id: row.id, name: row.name[locale] });
    }
    setRows((all) =>
      all.map((r) => (ok.includes(r.id) ? { ...r, status: "APPROVED", note: null } : r)),
    );
    setPicked(new Set());
    setFailed(bad);
    setBulkBusy(false);
    notices.show(t("products.bulk.done", { count: ok.length }));
  }

  function actions(row: ModerationItem) {
    const name = row.name[locale];
    return (
      <div className="flex flex-wrap gap-2">
        {row.status === "APPROVED" && (
          <Link
            href={`/products/${row.slug}`}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-sm underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <ExternalLink aria-hidden className="size-4" />
            {t("products.preview")}
            <span className="sr-only">: {name}</span>
          </Link>
        )}
        <DecisionButtons<ProductStatus>
          endpoint={`/api/admin/products/${row.id}`}
          name={name}
          actions={PRODUCT_ACTIONS[row.status]}
          templates={[
            {
              label: t("products.hallmarkMismatch.label"),
              text: t("products.hallmarkMismatch.text"),
            },
          ]}
          onDone={({ status, note }) => {
            setRows((all) => all.map((r) => (r.id === row.id ? { ...r, status, note } : r)));
            notices.show(t("done", { name, status: ts(status) }));
          }}
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <ListToolbar
        filter={filter}
        options={PRODUCT_FILTERS.map((s) => ({ value: s, label: ts(s) }))}
        labels={{ search: t("products.search"), status: t("statusLabel") }}
      />
      <p className="text-sm text-muted-foreground" aria-live="polite">
        {t("products.count", { count: total })}
      </p>

      {reviewable.length > 1 && (
        <div className="flex flex-col gap-3 rounded-lg border bg-card p-3 sm:flex-row sm:items-center sm:justify-between">
          <label className="flex min-h-11 items-center gap-3 text-sm font-medium">
            <input
              type="checkbox"
              checked={allPicked}
              onChange={toggleAll}
              disabled={bulkBusy}
              className="size-5 accent-primary"
            />
            {t("products.bulk.all", { count: reviewable.length })}
          </label>
          <div className="flex flex-wrap items-center gap-2">
            {confirming ? (
              <div
                role="group"
                aria-labelledby={questionId}
                className="flex flex-wrap items-center gap-2"
              >
                <span id={questionId} className="text-sm">
                  {t("products.bulk.confirm", { count: chosen.length })}
                </span>
                <Button
                  ref={yesRef}
                  type="button"
                  aria-describedby={questionId}
                  onClick={approvePicked}
                >
                  {t("products.bulk.yes")}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    backToApprove.current = true;
                    setConfirming(false);
                  }}
                >
                  {t("products.bulk.cancel")}
                </Button>
              </div>
            ) : (
              <Button
                ref={approveRef}
                type="button"
                aria-busy={bulkBusy}
                disabled={chosen.length === 0 || bulkBusy}
                onClick={() => setConfirming(true)}
              >
                {bulkBusy ? (
                  <Loader2 aria-hidden className="animate-spin" />
                ) : (
                  <CheckCheck aria-hidden />
                )}
                {t("products.bulk.approve", { count: chosen.length })}
              </Button>
            )}
          </div>
        </div>
      )}
      {failed.length > 0 && (
        <div role="alert" className="rounded-lg border border-destructive p-3 text-sm">
          <p className="font-medium text-destructive">
            {t("products.bulk.failed", { count: failed.length })}
          </p>
          <ul className="mt-1 list-disc pl-5">
            {failed.map((f) => (
              <li key={f.id}>{f.name}</li>
            ))}
          </ul>
        </div>
      )}

      {shown.length === 0 ? (
        <EmptyFiltered
          text={
            initialStatus === "IN_REVIEW" && !initialQuery && total === 0
              ? t("products.queueEmpty")
              : t("emptyFiltered")
          }
          clearLabel={t("clearFilters")}
          onClear={filter.clear}
        />
      ) : (
        <ul className="flex flex-col gap-3">
          {shown.map((row) => (
            <li
              key={row.id}
              className="flex flex-col gap-3 rounded-lg border bg-card p-3 md:flex-row md:items-center md:gap-4"
            >
              <div className="flex min-w-0 flex-1 gap-3">
                {reviewable.length > 1 && row.status === "IN_REVIEW" && (
                  <input
                    type="checkbox"
                    checked={picked.has(row.id)}
                    onChange={() => toggle(row.id)}
                    disabled={bulkBusy}
                    aria-label={t("products.bulk.pick", { name: row.name[locale] })}
                    className="mt-1 size-5 shrink-0 accent-primary"
                  />
                )}
                {row.imageUrl ? (
                  <Image
                    src={row.imageUrl}
                    alt=""
                    width={64}
                    height={80}
                    className="h-20 w-16 shrink-0 rounded-md bg-muted object-cover"
                  />
                ) : (
                  <span aria-hidden className="h-20 w-16 shrink-0 rounded-md bg-muted" />
                )}
                <div className="flex min-w-0 flex-col gap-1">
                  <p className="line-clamp-2 font-medium">{row.name[locale]}</p>
                  <p className="text-sm text-muted-foreground">
                    {[row.store.name, row.fineness].filter(Boolean).join(" · ")}
                  </p>
                  <p className="text-sm tabular-nums">
                    {row.priceFrom && formatPrice(row.priceFrom.amount, locale)}
                    {row.submittedAt && (
                      <span className="text-muted-foreground">
                        {row.priceFrom && " · "}
                        {t("submitted", { date: shortDate(row.submittedAt) })}
                      </span>
                    )}
                  </p>
                  <StatusBadge status={row.status} label={ts(row.status)} />
                  {row.hasAiImage && (
                    // An AI photo is checked against the original: same shape, colour and stones (#318).
                    <Badge
                      variant="outline"
                      className="h-auto shrink self-start text-left whitespace-normal"
                    >
                      <Sparkles aria-hidden className="shrink-0" />
                      {t("aiImage")}
                    </Badge>
                  )}
                  {row.videoUrl && (
                    // The moderator watches the clip before approving the product (#117).
                    <a
                      href={row.videoUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex min-h-11 items-center gap-1.5 self-start text-sm font-medium underline underline-offset-4"
                    >
                      <Video aria-hidden className="size-4" />
                      {t("watchVideo")}
                    </a>
                  )}
                  {row.note && <Note label={t("note")} text={row.note} />}
                </div>
              </div>
              {/* The row's own decisions wait while a bulk approval runs (#510). */}
              <fieldset disabled={bulkBusy} className="contents">
                {actions(row)}
              </fieldset>
            </li>
          ))}
        </ul>
      )}
      <ListPager path="/admin/products" data={data} query={initialQuery} status={initialStatus} />
    </div>
  );
}

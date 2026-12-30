"use client";

import { Coins, Eye, EyeOff, Pencil, Search, Send, Sparkles, TableProperties } from "lucide-react";
import Image from "next/image";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Link, useRouter } from "@/i18n/navigation";
import {
  DraftQuickEdit,
  type QuickFineness,
  type QuickOption,
  type QuickSaved,
} from "./draft-quick-edit";
import { AiReviewBadge } from "./ai-review-badge";
import { ProductDeleteButton } from "./product-delete-button";
import { StatusBadge } from "./status-badge";
import type { Locale } from "@/i18n/routing";
import type { BulkStatusResult } from "@/lib/merchant/bulk";
import { bulkPricingBody } from "@/lib/merchant/bulk-pricing";
import { sendJson } from "@/lib/merchant/client";
import { isMessage } from "@/lib/api/problem";
import { bakuDateTime } from "@/lib/merchant/intake";
import {
  filterRows,
  STATUS_FILTERS,
  toggledStatus,
  type StatusFilter,
} from "@/lib/merchant/filter";
import { allSelected, bulkTargets, toggled } from "@/lib/merchant/selection";
import { formatDecimal, formatPrice } from "@/lib/money";
import { notices } from "@/lib/notice";
import type { PricingMode, ProductStatus } from "@/types/api";
import type { MerchantProductRow } from "@/types/merchant";

const REASONS = ["unavailable", "network", "sessionExpired", "rateLimited"] as const;

/**
 * Product list with search and status filter. Both live in the URL
 * (?q=&status=) through history.replaceState, so a link from the dashboard
 * opens the filtered list and the server is not asked again on each key.
 */
export function ProductTable({
  rows: initial,
  initialQuery,
  initialStatus,
  quickOptions,
}: {
  rows: MerchantProductRow[];
  initialQuery: string;
  initialStatus: StatusFilter;
  /** Options of the drafts quick edit (#109). */
  quickOptions?: { categories: QuickOption[]; finenesses: QuickFineness[] };
}) {
  const t = useTranslations("Merchant.products");
  const ts = useTranslations("Merchant.status");
  const te = useTranslations("Merchant.errors");
  const locale = useLocale() as Locale;
  const router = useRouter();
  const [rows, setRows] = useState(initial);
  // Fresh rows from the server (router.refresh after a bulk change) replace the local copy.
  const [lastInitial, setLastInitial] = useState(initial);
  if (initial !== lastInitial) {
    setLastInitial(initial);
    setRows(initial);
  }
  const [quickOpen, setQuickOpen] = useState(false);
  /** Bumped after a bulk change, so the quick-edit table reads the drafts again. */
  const [quickKey, setQuickKey] = useState(0);
  const [q, setQ] = useState(initialQuery);
  const [status, setStatus] = useState<StatusFilter>(initialStatus);
  const [busy, setBusy] = useState<number | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkErrors, setBulkErrors] = useState<string[]>([]);
  const [pricingMode, setPricingMode] = useState<PricingMode | "">("");
  const [labor, setLabor] = useState("");
  const [pricingError, setPricingError] = useState<string | null>(null);
  const shown = filterRows(rows, q, status);
  /** Drafts in the current view; the API takes 100 per call. */
  const drafts = shown.filter((r) => r.status === "DRAFT").slice(0, 100);
  /** Ticked drafts (#109); with none ticked the bulk actions work on every draft in view. */
  const [selected, setSelected] = useState<Set<number>>(() => new Set());
  const targets = bulkTargets(drafts, selected);
  const draftIds = drafts.map((r) => r.id);

  function sync(nextQ: string, nextStatus: StatusFilter) {
    const sp = new URLSearchParams();
    if (nextQ.trim()) sp.set("q", nextQ.trim());
    if (nextStatus !== "ALL") sp.set("status", nextStatus);
    const s = sp.toString();
    window.history.replaceState(null, "", s ? `?${s}` : window.location.pathname);
  }

  /** Why a call failed: the backend's own sentence, a known reason, or `fallback`. */
  function reason(error: string | undefined, fallback: string) {
    if (error && isMessage(error)) return error;
    const known = REASONS.find((k) => k === error);
    return known ? te(known) : fallback;
  }

  async function toggle(row: MerchantProductRow) {
    const next = toggledStatus(row.status);
    if (!next) return;
    const name = row.name[locale];
    setBusy(row.id);
    const result = await sendJson("PATCH", `/api/merchant/products/${row.id}/status`, {
      status: next,
    });
    setBusy(null);
    if (!result.ok) {
      notices.show(reason(result.errors.form, t("toggleFailed")));
      return;
    }
    setRows((all) => all.map((r) => (r.id === row.id ? { ...r, status: next } : r)));
    notices.show(t(`toggled.${next}`, { name }));
    // Also drops the public pages this browser keeps.
    router.refresh();
  }

  /** Sends the drafts in view to review (#109); each one succeeds or fails on its own. */
  async function sendDrafts() {
    if (targets.rows.length === 0) return;
    setBulkBusy(true);
    setBulkErrors([]);
    const result = await sendJson<BulkStatusResult[]>(
      "POST",
      "/api/merchant/products/bulk-status",
      {
        ids: targets.rows.map((r) => r.id),
        status: "IN_REVIEW",
      },
    );
    setBulkBusy(false);
    if (!result.ok) {
      notices.show(reason(result.errors.form, t("bulkFailed")));
      return;
    }
    const done = new Map(
      result.data.filter((r) => r.ok && r.status).map((r) => [r.id, r.status as ProductStatus]),
    );
    // Still a draft: the store is being checked, the product goes to review by itself after it (V79).
    const requested = [...done.values()].filter((s) => s === "DRAFT").length;
    setRows((all) =>
      all.map((r) => {
        const next = done.get(r.id);
        if (!next) return r;
        const now = new Date().toISOString();
        return next === "DRAFT"
          ? { ...r, reviewRequestedAt: r.reviewRequestedAt ?? now }
          : { ...r, status: next, submittedAt: now, reviewRequestedAt: null };
      }),
    );
    const names = new Map(rows.map((r) => [r.id, r.name[locale]]));
    setBulkErrors(
      result.data
        .filter((r) => !r.ok)
        .map((r) => `${names.get(r.id) ?? r.id}: ${r.message ?? t("bulkFailed")}`),
    );
    notices.show(
      t(requested > 0 ? "bulkRequested" : "bulkSent", {
        done: done.size,
        total: result.data.length,
      }),
    );
  }

  /** Price mode and/or labour per gram of the drafts in view (#109), each on its own. */
  async function applyPricing() {
    const built = bulkPricingBody(
      targets.rows.map((r) => r.id),
      pricingMode,
      labor,
    );
    if (!built.ok) {
      setPricingError(t(`bulkPricing.${built.error}`));
      return;
    }
    setPricingError(null);
    setBulkBusy(true);
    setBulkErrors([]);
    const result = await sendJson<BulkStatusResult[]>(
      "POST",
      "/api/merchant/products/bulk-pricing",
      built.body,
    );
    setBulkBusy(false);
    if (!result.ok) {
      setPricingError(reason(result.errors.form, t("bulkFailed")));
      return;
    }
    const names = new Map(rows.map((r) => [r.id, r.name[locale]]));
    const done = result.data.filter((r) => r.ok).length;
    setBulkErrors(
      result.data
        .filter((r) => !r.ok)
        .map((r) => `${names.get(r.id) ?? r.id}: ${r.message ?? t("bulkFailed")}`),
    );
    notices.show(t("bulkPricing.done", { done, total: result.data.length }));
    if (done > 0) {
      // New prices: the server component reads the list again, no full page reload.
      setQuickKey((k) => k + 1);
      router.refresh();
    }
  }

  /** One row saved in the quick-edit table (#109): status, category and price in the list. */
  function quickSaved(saved: QuickSaved) {
    setRows((all) =>
      all.map((r) =>
        r.id === saved.id
          ? {
              ...r,
              status: saved.status,
              categoryId: saved.categoryId ?? r.categoryId,
              priceFrom: saved.priceFrom ?? r.priceFrom,
              updatedAt: new Date().toISOString(),
            }
          : r,
      ),
    );
  }

  const price = (row: MerchantProductRow) =>
    row.priceFrom === null ? "—" : t("fromPrice", { price: formatPrice(row.priceFrom, locale) });
  const updated = (iso: string) => {
    const [y, m, d] = iso.slice(0, 10).split("-");
    return `${d}.${m}.${y}`;
  };

  /** Tick box of one draft; other rows have none (only drafts take bulk actions). */
  function pick(row: MerchantProductRow) {
    if (row.status !== "DRAFT") return null;
    return (
      <input
        type="checkbox"
        checked={selected.has(row.id)}
        onChange={(e) => {
          const on = e.target.checked;
          setSelected((s) => toggled(s, row.id, on));
        }}
        aria-label={t("select.one", { name: row.name[locale] })}
        className="size-5 shrink-0 accent-primary"
      />
    );
  }

  /** "Awaiting approval" (#316): an AI Studio result of the product waits for the seller. */
  const aiBadge = (row: MerchantProductRow) => (
    <AiReviewBadge
      productId={row.id}
      count={row.aiReviewCount}
      label={t("aiWaiting")}
      name={t("aiWaitingNamed", { name: row.name[locale] })}
    />
  );

  /** The status; a draft that was sent while the store is being checked says so (V79). */
  const badge = (row: MerchantProductRow) =>
    row.status === "DRAFT" && row.reviewRequestedAt ? (
      <StatusBadge status="IN_REVIEW" label={t("requested")} />
    ) : (
      <StatusBadge status={row.status} label={ts(row.status)} />
    );

  /** When the product was sent; only while it waits. */
  function sentAt(row: MerchantProductRow) {
    const at =
      row.status === "IN_REVIEW"
        ? row.submittedAt
        : row.status === "DRAFT"
          ? row.reviewRequestedAt
          : null;
    return (
      at && (
        <span className="text-xs text-muted-foreground">
          {t("sentAt", { at: bakuDateTime(at) })}
        </span>
      )
    );
  }

  function actions(row: MerchantProductRow) {
    const name = row.name[locale];
    const next = toggledStatus(row.status);
    return (
      <div className="flex flex-wrap gap-2">
        <Link
          href={`/merchant/products/${row.id}/edit`}
          aria-label={t("editNamed", { name })}
          className={buttonVariants({ variant: "outline", size: "lg" })}
        >
          <Pencil aria-hidden />
          {t("edit")}
        </Link>
        <Link
          href={`/merchant/products/${row.id}/ai-studio`}
          aria-label={t("aiStudioNamed", { name })}
          className={buttonVariants({ variant: "ghost", size: "lg" })}
        >
          <Sparkles aria-hidden />
          {t("aiStudio")}
        </Link>
        {next && (
          <Button
            type="button"
            variant="ghost"
            size="lg"
            disabled={busy === row.id}
            aria-label={t("toggleNamed", {
              action: next === "INACTIVE" ? t("deactivate") : t("activate"),
              name,
            })}
            onClick={() => void toggle(row)}
          >
            {next === "INACTIVE" ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
            {next === "INACTIVE" ? t("deactivate") : t("activate")}
          </Button>
        )}
        <ProductDeleteButton
          id={row.id}
          name={name}
          onDeleted={() => setRows((all) => all.filter((r) => r.id !== row.id))}
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="relative flex-1">
          <Search
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            type="search"
            aria-label={t("search")}
            placeholder={t("search")}
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              sync(e.target.value, status);
            }}
            className="h-11 pl-9"
          />
        </div>
        <label className="flex flex-col gap-1 text-sm font-medium sm:w-56">
          {t("statusLabel")}
          <select
            value={status}
            onChange={(e) => {
              const v = e.target.value as StatusFilter;
              setStatus(v);
              sync(q, v);
            }}
            className="h-11 rounded-lg border border-input bg-background px-2.5 text-base font-normal outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm"
          >
            {STATUS_FILTERS.map((s) => (
              <option key={s} value={s}>
                {ts(s)}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground" aria-live="polite">
          {t("count", { count: shown.length })}
        </p>
        {drafts.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {quickOptions && (
              <Button
                type="button"
                variant="outline"
                size="lg"
                aria-expanded={quickOpen}
                aria-controls="drafts-quick-edit"
                onClick={() => setQuickOpen((o) => !o)}
              >
                <TableProperties aria-hidden />
                {quickOpen ? t("quick.close") : t("quick.open", { count: drafts.length })}
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              size="lg"
              disabled={bulkBusy}
              onClick={() => void sendDrafts()}
              className="h-auto min-h-10 max-w-full shrink py-1.5 whitespace-normal pointer-coarse:h-auto pointer-coarse:min-h-11"
            >
              <Send aria-hidden />
              {targets.selection
                ? t("bulkReviewSelected", { count: targets.rows.length })
                : t("bulkReview", { count: drafts.length })}
            </Button>
          </div>
        )}
      </div>
      {drafts.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
          <label className="flex min-h-11 items-center gap-3">
            <input
              type="checkbox"
              checked={allSelected(selected, draftIds)}
              onChange={(e) =>
                setSelected(e.target.checked ? new Set(draftIds) : new Set<number>())
              }
              className="size-5 shrink-0 accent-primary"
            />
            {t("select.all", { count: drafts.length })}
          </label>
          <p className="text-muted-foreground" aria-live="polite">
            {targets.selection
              ? t("select.some", { count: targets.rows.length })
              : t("select.none")}
          </p>
          {targets.selection && (
            <Button
              type="button"
              variant="ghost"
              size="lg"
              onClick={() => setSelected(new Set<number>())}
            >
              {t("select.clear")}
            </Button>
          )}
        </div>
      )}
      {quickOpen && quickOptions && drafts.length > 0 && (
        <section
          id="drafts-quick-edit"
          aria-labelledby="drafts-quick-edit-title"
          className="flex flex-col gap-2 rounded-lg border bg-card p-4"
        >
          <h2 id="drafts-quick-edit-title" className="text-base font-medium">
            {t("quick.title")}
          </h2>
          <DraftQuickEdit
            key={quickKey}
            drafts={drafts}
            categories={quickOptions.categories}
            finenesses={quickOptions.finenesses}
            onSaved={quickSaved}
          />
        </section>
      )}
      {drafts.length > 0 && (
        <details className="group rounded-lg border bg-card p-4">
          <summary className="flex cursor-pointer items-center gap-2 text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
            <Coins aria-hidden className="size-4 text-gold-text" />
            {t("bulkPricing.title", { count: targets.rows.length })}
          </summary>
          <form
            noValidate
            className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end"
            onSubmit={(e) => {
              e.preventDefault();
              void applyPricing();
            }}
          >
            <label className="flex flex-col gap-1 text-sm font-medium sm:w-56">
              {t("bulkPricing.mode")}
              <select
                value={pricingMode}
                onChange={(e) => setPricingMode(e.target.value as PricingMode | "")}
                className="h-11 rounded-lg border border-input bg-background px-2.5 text-base font-normal outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm"
              >
                <option value="">{t("bulkPricing.keep")}</option>
                <option value="FIXED">{t("bulkPricing.FIXED")}</option>
                <option value="METAL_LINKED">{t("bulkPricing.METAL_LINKED")}</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-sm font-medium sm:w-56">
              {t("bulkPricing.labor")}
              <Input
                inputMode="decimal"
                value={labor}
                disabled={pricingMode === "FIXED"}
                onChange={(e) => setLabor(e.target.value)}
                aria-invalid={pricingError ? true : undefined}
                aria-describedby="bulk-pricing-hint"
                className="h-11"
              />
            </label>
            <Button type="submit" variant="outline" size="lg" disabled={bulkBusy}>
              {targets.selection ? t("bulkPricing.applySelected") : t("bulkPricing.apply")}
            </Button>
          </form>
          <p id="bulk-pricing-hint" className="mt-2 text-xs text-muted-foreground">
            {t("bulkPricing.hint")}
          </p>
          {pricingError && (
            <p role="alert" className="mt-2 text-sm text-destructive">
              {pricingError}
            </p>
          )}
        </details>
      )}
      {bulkErrors.length > 0 && (
        <ul
          role="alert"
          className="flex flex-col gap-1 rounded-md border border-destructive/40 p-3 text-sm text-destructive"
        >
          {bulkErrors.map((m, i) => (
            <li key={i}>{m}</li>
          ))}
        </ul>
      )}

      {shown.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed px-4 py-12 text-center">
          <p>{t("emptyFiltered")}</p>
          <Button
            type="button"
            variant="outline"
            size="lg"
            onClick={() => {
              setQ("");
              setStatus("ALL");
              sync("", "ALL");
            }}
          >
            {t("clearFilters")}
          </Button>
        </div>
      ) : (
        <>
          {/* Phones: one card per product. */}
          <ul className="flex flex-col gap-3 md:hidden">
            {shown.map((row) => (
              <li key={row.id} className="flex flex-col gap-3 rounded-lg border bg-card p-3">
                <div className="flex gap-3">
                  {row.status === "DRAFT" && (
                    <label className="-m-2 flex min-h-11 min-w-11 items-start justify-center p-2">
                      {pick(row)}
                    </label>
                  )}
                  <Link
                    href={`/merchant/products/${row.id}`}
                    tabIndex={-1}
                    aria-hidden
                    className="self-start"
                  >
                    <Thumb row={row} />
                  </Link>
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <Link
                      href={`/merchant/products/${row.id}`}
                      className="line-clamp-2 rounded-sm text-sm font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
                    >
                      {row.name[locale]}
                    </Link>
                    <div className="flex flex-wrap gap-1.5">
                      {badge(row)}
                      {aiBadge(row)}
                    </div>
                    {sentAt(row)}
                    <p className="text-sm tabular-nums">{price(row)}</p>
                  </div>
                </div>
                {row.reviewNote && (
                  <p className="rounded-md bg-muted p-2 text-xs">
                    <span className="font-semibold">{t("adminNote")}: </span>
                    {row.reviewNote}
                  </p>
                )}
                {actions(row)}
              </li>
            ))}
          </ul>

          {/* Desktop: a real table, so screen readers get headers per cell. */}
          <div className="hidden overflow-x-auto rounded-lg border md:block">
            <table className="w-full text-sm">
              <thead className="bg-muted text-left">
                <tr>
                  <th scope="col" className="w-10 p-3 font-medium">
                    <span className="sr-only">{t("select.col")}</span>
                  </th>
                  <th scope="col" className="p-3 font-medium">
                    {t("colProduct")}
                  </th>
                  <th scope="col" className="p-3 font-medium">
                    {t("colStatus")}
                  </th>
                  <th scope="col" className="p-3 text-right font-medium">
                    {t("colPrice")}
                  </th>
                  <th scope="col" className="p-3 text-right font-medium">
                    {t("colViews")}
                  </th>
                  <th scope="col" className="p-3 font-medium">
                    {t("colUpdated")}
                  </th>
                  <th scope="col" className="p-3 font-medium">
                    {t("colActions")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {shown.map((row) => (
                  <tr key={row.id} className="border-t align-middle">
                    <td className="p-3">{pick(row)}</td>
                    <th scope="row" className="p-3 text-left font-normal">
                      <div className="flex items-center gap-3">
                        <Link
                          href={`/merchant/products/${row.id}`}
                          tabIndex={-1}
                          aria-hidden
                          className="shrink-0"
                        >
                          <Thumb row={row} />
                        </Link>
                        <div className="flex min-w-0 flex-col gap-1">
                          <Link
                            href={`/merchant/products/${row.id}`}
                            className="line-clamp-2 rounded-sm font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
                          >
                            {row.name[locale]}
                          </Link>
                          <span className="text-xs text-muted-foreground">
                            {t("variants", { count: row.variantCount })}
                          </span>
                          {row.reviewNote && (
                            <span className="text-xs text-destructive">
                              {t("adminNote")}: {row.reviewNote}
                            </span>
                          )}
                        </div>
                      </div>
                    </th>
                    <td className="p-3">
                      <div className="flex flex-col items-start gap-1">
                        <div className="flex flex-wrap gap-1.5">
                          {badge(row)}
                          {aiBadge(row)}
                        </div>
                        {sentAt(row)}
                      </div>
                    </td>
                    <td className="p-3 text-right whitespace-nowrap tabular-nums">
                      {row.priceFrom === null ? "—" : formatPrice(row.priceFrom, locale)}
                    </td>
                    <td className="p-3 text-right tabular-nums">
                      {row.views === null ? "—" : formatDecimal(String(row.views), locale)}
                    </td>
                    <td className="p-3 whitespace-nowrap tabular-nums">{updated(row.updatedAt)}</td>
                    <td className="p-3">{actions(row)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

function Thumb({ row }: { row: MerchantProductRow }) {
  return row.imageUrl ? (
    <Image
      src={row.imageUrl}
      alt=""
      width={56}
      height={70}
      className="h-[70px] w-14 shrink-0 rounded-md bg-muted object-cover"
    />
  ) : (
    <span aria-hidden className="h-[70px] w-14 shrink-0 rounded-md bg-muted" />
  );
}

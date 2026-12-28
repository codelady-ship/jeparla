"use client";

import { BellRing, Check, Pencil, RotateCcw, Trash2, X } from "lucide-react";
import Image from "next/image";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useId, useState } from "react";
import { MaterialBadge, materialLabel } from "@/components/product/material-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { formatPrice } from "@/lib/money";
import {
  parseTarget,
  targetReached,
  type PriceAlert,
  type PriceAlertSettings,
} from "@/lib/price-alerts";
import { useOwnChunk } from "@/lib/use-chunk";

type Load = { status: "loading" } | { status: "error" } | { status: "done"; rows: PriceAlert[] };

/** Browser push (#365): its own chunk, loaded only on the account page. */
const loadPush = () => import("./push-toggle");

/**
 * The buyer's price targets on the account page (#359): each with the price now, whether it
 * was reached, and edit and delete; plus the notice settings (#365): e-mail on/off, news of
 * the stores the buyer likes, and browser push. Price notifications on the site always
 * arrive; e-mail, store news and push are the buyer's choice.
 */
export function PriceAlertsManager() {
  const t = useTranslations("Account.priceAlerts");
  const [load, setLoad] = useState<Load>({ status: "loading" });
  const [settings, setSettings] = useState<PriceAlertSettings | null>(null);
  const [attempt, setAttempt] = useState(0);
  const push = useOwnChunk(loadPush);
  const switchId = useId();
  const newsId = useId();

  useEffect(() => {
    const ctrl = new AbortController();
    const get = <T,>(url: string) =>
      fetch(url, { signal: ctrl.signal }).then((r) => {
        if (!r.ok) throw new Error(String(r.status));
        return r.json() as Promise<T>;
      });
    get<PriceAlert[]>("/api/price-alerts")
      .then((rows) => setLoad({ status: "done", rows: Array.isArray(rows) ? rows : [] }))
      .catch(() => !ctrl.signal.aborted && setLoad({ status: "error" }));
    get<Partial<PriceAlertSettings>>("/api/price-alerts/settings")
      .then((s) =>
        setSettings({
          emailEnabled: s.emailEnabled !== false,
          storeNewsEnabled: s.storeNewsEnabled !== false,
        }),
      )
      .catch(() => undefined);
    return () => ctrl.abort();
  }, [attempt]);

  const update = useCallback((id: number, next: PriceAlert | null) => {
    setLoad((l) =>
      l.status !== "done"
        ? l
        : {
            status: "done",
            rows: next
              ? l.rows.map((r) => (r.product.id === id ? next : r))
              : l.rows.filter((r) => r.product.id !== id),
          },
    );
  }, []);

  async function save(next: PriceAlertSettings) {
    const before = settings;
    setSettings(next);
    const res = await fetch("/api/price-alerts/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(next),
    }).catch(() => null);
    if (!res?.ok) setSettings(before);
  }

  return (
    <section
      id="price-alerts"
      aria-labelledby="price-alerts-title"
      className="flex scroll-mt-24 flex-col gap-4"
    >
      <div className="flex flex-col gap-1">
        <h2 id="price-alerts-title" className="text-2xl">
          {t("title")}
        </h2>
        <p className="text-sm text-muted-foreground">{t("intro")}</p>
      </div>

      {/* Price e-mails point here: "in your account, in the notification settings". */}
      <h3 className="text-lg font-semibold">{t("settingsTitle")}</h3>
      <div className="-mt-2 flex items-start justify-between gap-4 rounded-lg border p-4">
        <div className="flex flex-col gap-1">
          <label id={`${switchId}-label`} htmlFor={switchId} className="text-sm font-medium">
            {t("email")}
          </label>
          <p id={`${switchId}-hint`} className="text-xs text-muted-foreground">
            {t("emailHint")}
          </p>
        </div>
        <Switch
          id={switchId}
          aria-labelledby={`${switchId}-label`}
          aria-describedby={`${switchId}-hint`}
          checked={settings?.emailEnabled ?? false}
          disabled={settings === null}
          onCheckedChange={(on) => settings && void save({ ...settings, emailEnabled: on })}
        />
      </div>
      <div className="flex items-start justify-between gap-4 rounded-lg border p-4">
        <div className="flex flex-col gap-1">
          <label id={`${newsId}-label`} htmlFor={newsId} className="text-sm font-medium">
            {t("storeNews")}
          </label>
          <p id={`${newsId}-hint`} className="text-xs text-muted-foreground">
            {t("storeNewsHint")}
          </p>
        </div>
        <Switch
          id={newsId}
          aria-labelledby={`${newsId}-label`}
          aria-describedby={`${newsId}-hint`}
          checked={settings?.storeNewsEnabled ?? false}
          disabled={settings === null}
          onCheckedChange={(on) => settings && void save({ ...settings, storeNewsEnabled: on })}
        />
      </div>
      {push && <push.default />}

      {load.status === "loading" ? (
        <div className="flex flex-col gap-3" aria-busy="true">
          <Skeleton className="h-24 w-full rounded-lg" />
          <Skeleton className="h-24 w-full rounded-lg" />
        </div>
      ) : load.status === "error" ? (
        <div role="alert" className="flex flex-col items-start gap-3 rounded-lg border p-4">
          <p className="text-sm text-muted-foreground">{t("loadError")}</p>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setLoad({ status: "loading" });
              setAttempt((n) => n + 1);
            }}
          >
            <RotateCcw aria-hidden />
            {t("retry")}
          </Button>
        </div>
      ) : load.rows.length === 0 ? (
        <p className="flex gap-3 rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
          <BellRing aria-hidden className="size-5 shrink-0" />
          {t("empty")}
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {load.rows.map((a) => (
            <li key={a.product.id}>
              <AlertRow alert={a} onChange={(next) => update(a.product.id, next)} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function AlertRow({
  alert: a,
  onChange,
}: {
  alert: PriceAlert;
  onChange: (next: PriceAlert | null) => void;
}) {
  const t = useTranslations("Account.priceAlerts");
  const te = useTranslations("PriceAlerts.errors");
  const locale = useLocale() as Locale;
  const format = useFormatter();
  const tp = useTranslations("Product");
  const inputId = useId();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(a.target.amount);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const p = a.product;
  const name = p.name[locale];
  const reached = targetReached(a.target, p.priceFrom);
  const image = p.images[0];

  const failure = (status: number) =>
    te(
      status === 400
        ? "invalid"
        : status === 404
          ? "unlisted"
          : status === 409
            ? "limit"
            : status === 401
              ? "signedOut"
              : "unavailable",
    );

  async function save() {
    const parsed = parseTarget(value, p.priceFrom);
    if (!parsed.ok) return setError(te(parsed.error));
    setBusy(true);
    const res = await fetch(`/api/price-alerts/${p.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ amount: parsed.amount, currency: "AZN" }),
    }).catch(() => null);
    setBusy(false);
    if (!res?.ok) return setError(failure(res?.status ?? 0));
    setError(null);
    setEditing(false);
    onChange({ ...a, target: { amount: parsed.amount, currency: "AZN" }, notifiedAt: null });
  }

  async function remove() {
    setBusy(true);
    const res = await fetch(`/api/price-alerts/${p.id}`, { method: "DELETE" }).catch(() => null);
    setBusy(false);
    if (!res?.ok) return setError(failure(res?.status ?? 0));
    onChange(null);
  }

  return (
    <div className="flex gap-4 rounded-lg border bg-card p-4">
      <div className="relative aspect-[4/5] w-16 shrink-0 self-start overflow-hidden rounded-md bg-muted">
        {image && (
          <Image
            src={image.url}
            alt=""
            fill
            sizes="64px"
            unoptimized={image.url.endsWith(".svg")}
            className="object-cover"
          />
        )}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <Link
          href={`/products/${p.slug}`}
          prefetch={false}
          className="line-clamp-2 link-underline text-sm font-medium"
        >
          {name}
        </Link>
        <p className="text-xs text-muted-foreground">{p.store.name}</p>
        <MaterialBadge product={p} label={materialLabel(p, tp)} />
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm tabular-nums">
          <span className="font-semibold">
            {t("target", { price: formatPrice(a.target.amount, locale) })}
          </span>
          <span className="text-muted-foreground">
            {t("now", { price: formatPrice(p.priceFrom.amount, locale) })}
          </span>
          {reached ? (
            <Badge variant="gold">{t("reached")}</Badge>
          ) : (
            <Badge variant="outline">{t("waiting")}</Badge>
          )}
        </p>
        {a.notifiedAt && (
          <p className="text-xs text-muted-foreground">
            {t("notifiedOn", {
              date: format.dateTime(new Date(a.notifiedAt), {
                day: "numeric",
                month: "long",
                timeZone: "Asia/Baku",
              }),
            })}
          </p>
        )}
        {editing ? (
          <form
            noValidate
            className="mt-1 flex flex-wrap items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            <label htmlFor={inputId} className="sr-only">
              {t("editItem", { name })}
            </label>
            <Input
              id={inputId}
              inputMode="decimal"
              autoComplete="off"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              aria-invalid={error ? true : undefined}
              className="w-32 tabular-nums pointer-coarse:h-11"
            />
            <Button type="submit" size="sm" disabled={busy} className="pointer-coarse:h-11">
              <Check aria-hidden />
              {t("save")}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="pointer-coarse:size-11"
              aria-label={t("cancel")}
              onClick={() => {
                setEditing(false);
                setValue(a.target.amount);
                setError(null);
              }}
            >
              <X aria-hidden />
            </Button>
          </form>
        ) : (
          <div className="mt-1 flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="pointer-coarse:h-11"
              aria-label={t("editItem", { name })}
              onClick={() => setEditing(true)}
            >
              <Pencil aria-hidden />
              {t("edit")}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={busy}
              className="pointer-coarse:h-11"
              aria-label={t("deleteItem", { name })}
              onClick={() => void remove()}
            >
              <Trash2 aria-hidden />
              {t("delete")}
            </Button>
          </div>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}

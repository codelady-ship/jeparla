"use client";

import { BellRing, LoaderCircle, LogIn, Trash2 } from "lucide-react";
import { useLocale } from "next-intl";
import { useEffect, useId, useState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Link } from "@/i18n/navigation";
import { formatPrice } from "@/lib/money";
import { parseTarget, type PriceAlert } from "@/lib/price-alerts";
import { signedIn } from "@/lib/saved/account";
import type { Money } from "@/types/api";
import { cn } from "cn";

/** Texts with `{price}` are raw templates, filled in here. */
export type PriceAlertLabels = {
  open: string;
  title: string;
  text: string;
  current: string;
  amount: string;
  amountHint: string;
  save: string;
  delete: string;
  saved: string;
  deleted: string;
  loading: string;
  manage: string;
  signInTitle: string;
  signInText: string;
  signIn: string;
  register: string;
  close: string;
  errors: Record<
    "invalid" | "notBelow" | "limit" | "unavailable" | "signedOut" | "unlisted",
    string
  >;
};

type State =
  | { kind: "signin" }
  | { kind: "loading" }
  | { kind: "form"; existing: string | null; message?: string; error?: string; busy?: boolean };

const fill = (template: string, price: string) => template.replace("{price}", price);

/**
 * "Tell me when the price drops" (#359): the buyer names a price; when the product reaches it
 * or goes lower the backend sends one notification (on the site, and by e-mail when on). The
 * target lives in the account, so a guest is asked to sign in first.
 */
export function PriceAlertDialog({
  productId,
  slug,
  price,
  labels,
  defaultOpen = false,
}: {
  /** Opened at once: the lazy trigger mounts the dialog only after the first press. */
  defaultOpen?: boolean;
  productId: number;
  slug: string;
  /** The current "from" price shown in the dialog and compared with the target. */
  price: Money;
  labels: PriceAlertLabels;
}) {
  const locale = useLocale();
  const inputId = useId();
  const hintId = useId();
  const [open, setOpen] = useState(defaultOpen);
  const [value, setValue] = useState("");
  const [state, setState] = useState<State>(() =>
    defaultOpen && !signedIn() ? { kind: "signin" } : { kind: "loading" },
  );
  const current = formatPrice(price.amount, locale);

  async function load() {
    if (!signedIn()) return setState({ kind: "signin" });
    setState({ kind: "loading" });
    await fetchRows();
  }

  /** The buyer's current target for this product, if any (state is set only after the answer). */
  async function fetchRows() {
    try {
      const res = await fetch("/api/price-alerts");
      if (res.status === 401) return setState({ kind: "signin" });
      const rows = res.ok ? ((await res.json()) as PriceAlert[]) : [];
      const mine = Array.isArray(rows) ? rows.find((r) => r.product.id === productId) : undefined;
      setValue(mine ? mine.target.amount : "");
      setState({ kind: "form", existing: mine?.target.amount ?? null });
    } catch {
      setState({ kind: "form", existing: null });
    }
  }

  // Backend codes: 400 priceAlerts.amount, 404 unlisted product, 409 priceAlerts.limit.
  useEffect(() => {
    if (defaultOpen && signedIn()) void fetchRows();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, for the first press only
  }, []);

  const failure = (status: number) =>
    status === 400
      ? labels.errors.invalid
      : status === 404
        ? labels.errors.unlisted
        : status === 409
          ? labels.errors.limit
          : status === 401
            ? labels.errors.signedOut
            : labels.errors.unavailable;

  async function save(existing: string | null) {
    const parsed = parseTarget(value, price);
    if (!parsed.ok) return setState({ kind: "form", existing, error: labels.errors[parsed.error] });
    setState({ kind: "form", existing, busy: true });
    try {
      const res = await fetch(`/api/price-alerts/${productId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amount: parsed.amount, currency: "AZN" }),
      });
      if (!res.ok) return setState({ kind: "form", existing, error: failure(res.status) });
      setValue(parsed.amount);
      setState({
        kind: "form",
        existing: parsed.amount,
        message: fill(labels.saved, formatPrice(parsed.amount, locale)),
      });
    } catch {
      setState({ kind: "form", existing, error: labels.errors.unavailable });
    }
  }

  async function remove(existing: string) {
    setState({ kind: "form", existing, busy: true });
    try {
      const res = await fetch(`/api/price-alerts/${productId}`, { method: "DELETE" });
      if (!res.ok) return setState({ kind: "form", existing, error: failure(res.status) });
      setValue("");
      setState({ kind: "form", existing: null, message: labels.deleted });
    } catch {
      setState({ kind: "form", existing, error: labels.errors.unavailable });
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) void load();
      }}
    >
      <DialogTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="self-start pointer-coarse:h-11"
          />
        }
      >
        <BellRing aria-hidden />
        {labels.open}
      </DialogTrigger>
      <DialogContent closeLabel={labels.close}>
        {state.kind === "signin" ? (
          <>
            <DialogHeader>
              <DialogTitle>{labels.signInTitle}</DialogTitle>
              <DialogDescription>{labels.signInText}</DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Link
                href={`/register?next=/products/${slug}`}
                prefetch={false}
                className={cn(buttonVariants({ variant: "outline" }), "pointer-coarse:h-11")}
              >
                {labels.register}
              </Link>
              <Link
                href={`/login?next=/products/${slug}`}
                prefetch={false}
                className={cn(buttonVariants(), "pointer-coarse:h-11")}
              >
                <LogIn aria-hidden />
                {labels.signIn}
              </Link>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>{labels.title}</DialogTitle>
              <DialogDescription>{labels.text}</DialogDescription>
            </DialogHeader>
            <p className="text-sm">
              {fill(labels.current, "")}
              <strong className="font-semibold tabular-nums">{current}</strong>
            </p>
            {state.kind === "loading" ? (
              <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
                <LoaderCircle aria-hidden className="size-4 animate-spin motion-reduce:hidden" />
                {labels.loading}
              </p>
            ) : (
              <form
                className="flex flex-col gap-4"
                noValidate
                onSubmit={(e) => {
                  e.preventDefault();
                  void save(state.existing);
                }}
              >
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor={inputId}>{labels.amount}</Label>
                  <Input
                    id={inputId}
                    inputMode="decimal"
                    autoComplete="off"
                    value={value}
                    onChange={(e) => setValue(e.target.value)}
                    aria-describedby={hintId}
                    aria-invalid={state.error ? true : undefined}
                    className="tabular-nums pointer-coarse:h-11"
                  />
                  <p id={hintId} className="text-xs text-muted-foreground">
                    {state.error ? (
                      <span role="alert" className="text-destructive">
                        {state.error}
                      </span>
                    ) : (
                      labels.amountHint
                    )}
                  </p>
                </div>
                <p role="status" className="text-sm empty:hidden">
                  {state.message}
                </p>
                <DialogFooter className="items-center sm:justify-between">
                  <Link
                    href="/account#price-alerts"
                    prefetch={false}
                    className="link-underline text-sm"
                  >
                    {labels.manage}
                  </Link>
                  <div className="flex flex-col-reverse gap-2 sm:flex-row">
                    {state.existing && (
                      <Button
                        type="button"
                        variant="outline"
                        disabled={state.busy}
                        className="pointer-coarse:h-11"
                        onClick={() => state.existing && void remove(state.existing)}
                      >
                        <Trash2 aria-hidden />
                        {labels.delete}
                      </Button>
                    )}
                    <Button type="submit" disabled={state.busy} className="pointer-coarse:h-11">
                      {labels.save}
                    </Button>
                  </div>
                </DialogFooter>
              </form>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

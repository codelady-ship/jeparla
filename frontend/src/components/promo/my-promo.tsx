"use client";

import { Check, Clock, Ticket } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Link } from "@/i18n/navigation";
import type { MyPromo } from "@/types/promo";
import { useSend } from "./use-send";

/**
 * The customer's promo code on the account page (#399): get it with a name and number, see
 * where it works, and confirm the purchase once. The confirmation is final, so it asks first.
 */
export function MyPromoCard({ promo, name }: { promo: MyPromo; name: string }) {
  const t = useTranslations("Promo.mine");
  const id = useId();
  const { busy, error, send } = useSend();
  const [store, setStore] = useState("");
  const [open, setOpen] = useState(false);
  const { code, use, stores } = promo;
  const target = use
    ? { id: use.storeId, name: use.storeName }
    : stores.find((s) => String(s.id) === store);

  async function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    await send("/api/promo", "POST", { name: form.get("name"), phone: form.get("phone") });
  }

  async function confirm() {
    if (target) await send("/api/promo/confirm", "POST", { storeId: target.id });
    setOpen(false);
  }

  const problem = error && (
    <p role="alert" className="text-sm text-destructive">
      {error}
    </p>
  );

  if (!code)
    return (
      <form onSubmit={create} className="flex flex-col gap-4 rounded-lg border p-5">
        <p className="text-sm text-muted-foreground">{t("intro")}</p>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-name`}>{t("name")}</Label>
          <Input
            id={`${id}-name`}
            name="name"
            defaultValue={name}
            autoComplete="name"
            required
            minLength={3}
            maxLength={120}
            className="h-11"
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-phone`}>{t("phone")}</Label>
          <Input
            id={`${id}-phone`}
            name="phone"
            type="tel"
            autoComplete="tel"
            required
            maxLength={30}
            className="h-11"
          />
        </div>
        <p className="text-xs text-muted-foreground">{t("privacy")}</p>
        {problem}
        <Button type="submit" disabled={busy} className="h-11 self-start">
          <Ticket aria-hidden />
          {t("get")}
        </Button>
      </form>
    );

  return (
    <div className="flex flex-col gap-4 rounded-lg border p-5">
      <div className="flex flex-col gap-1">
        <p className="text-sm text-muted-foreground">{t("yourCode")}</p>
        <p className="font-mono text-2xl font-semibold tracking-wide break-all">{code}</p>
      </div>
      {use ? (
        <>
          <p className="text-sm">
            {t("usedIn", { percent: use.percent })}{" "}
            <Link href={`/stores/${use.storeSlug}`} prefetch={false} className="link-underline">
              {use.storeName}
            </Link>
          </p>
          <ul className="flex flex-col gap-1 text-sm">
            {(["customerConfirmedAt", "storeConfirmedAt"] as const).map((side) => (
              <li key={side} className="flex items-center gap-2">
                {use[side] ? (
                  <Check aria-hidden className="size-4 text-gold-text" />
                ) : (
                  <Clock aria-hidden className="size-4 text-muted-foreground" />
                )}
                {t(`${side}.${use[side] ? "yes" : "no"}`)}
              </li>
            ))}
          </ul>
        </>
      ) : stores.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("noStores")}</p>
      ) : (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-store`}>{t("store")}</Label>
          <select
            id={`${id}-store`}
            value={store}
            onChange={(e) => setStore(e.target.value)}
            className="h-11 rounded-md border border-input bg-background px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <option value="">{t("choose")}</option>
            {stores.map((s) => (
              <option key={s.id} value={s.id}>
                {t("storeOption", { name: s.name, percent: s.percent })}
              </option>
            ))}
          </select>
          <p className="text-xs text-muted-foreground">{t("rule")}</p>
        </div>
      )}
      {problem}
      {!use?.customerConfirmedAt && (use || stores.length > 0) && (
        <Button
          disabled={!target || busy}
          onClick={() => setOpen(true)}
          className="h-11 self-start"
        >
          {t("used")}
        </Button>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent closeLabel={t("cancel")}>
          <DialogHeader>
            <DialogTitle>{t("confirmTitle", { name: target?.name ?? "" })}</DialogTitle>
            <DialogDescription>{t("confirmText")}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)} className="h-11">
              {t("cancel")}
            </Button>
            <Button onClick={confirm} disabled={busy} className="h-11">
              {t("confirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

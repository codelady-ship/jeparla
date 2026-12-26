"use client";

import { ArrowLeft, ArrowRight, Loader2 } from "lucide-react";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Link, useRouter } from "@/i18n/navigation";
import { postAuth } from "@/lib/auth/actions";
import { fieldErrors, PASSWORD_MIN, type FieldErrors } from "@/lib/auth/schemas";
import { isTaxId, taxIdLegalType } from "@/lib/seller/tax-id";
import { CITIES } from "@/lib/seller/cities";
import { firstOpenStep, sellerDraft, type SellerDraft } from "@/lib/seller/draft";
import { accountStep, LEGAL_TYPES, normalizePhone, storeStep } from "@/lib/seller/schemas";
import { sendJson } from "@/lib/merchant/client";
import type { ApplyResult } from "@/lib/seller/apply";
import type { ModelChoice } from "@/types/ai";
import { PasswordField, RadioGroupField, SelectField, TextField } from "./fields";
import { SellerDone } from "./seller-done";
import { Stepper } from "./stepper";
import { isMessage } from "@/lib/api/problem";

// Beside the form, not part of it: its code does not hold up the first field.
const ModelPicker = dynamic(() =>
  import("@/components/merchant/model-picker").then((m) => m.ModelPicker),
);

const STEP_KEYS = ["1", "2"] as const;
const STEPS = STEP_KEYS.length;
const noop = () => () => {};

/** The WhatsApp number is still the one filled in from the account, not one the seller chose. */
const sameNumber = (a: string, b: string) =>
  a === b || (normalizePhone(a) !== null && normalizePhone(a) === normalizePhone(b));

/**
 * Seller sign-up in two short steps (#562): the account and the store. Documents, products, the
 * Instagram link and the rest come after it, on the last screen and in the cabinet. The step is in
 * the URL (?step=2) so the browser Back button moves between steps; the draft is in localStorage so
 * a refresh loses nothing except the password, which is kept in memory only. When the account
 * exists but the store was not saved (#533), the form stays, says so and sends only the store.
 * `cabinet` is the store step alone, on /merchant, for a signed-in seller without a store.
 * `models` is the AI model library (#582): beside the form (below it on phones) the seller may
 * pick any of them. The pick is optional and sent after the store is saved.
 */
export function SellerWizard({
  cabinet = false,
  models = [],
}: {
  cabinet?: boolean;
  models?: ModelChoice[];
}) {
  const t = useTranslations("Sell");
  const ta = useTranslations("Auth");
  const router = useRouter();
  const params = useSearchParams();
  const hydrated = useSyncExternalStore(
    noop,
    () => true,
    () => false,
  );
  const draft = useSyncExternalStore(
    sellerDraft.subscribe,
    sellerDraft.get,
    sellerDraft.serverSnapshot,
  );
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [pending, setPending] = useState(false);
  // In the cabinet the server says there is no store, so an older draft's progress does not count.
  const [cabinetDone, setCabinetDone] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const alertRef = useRef<HTMLParagraphElement>(null);

  const hasAccount = cabinet || draft.accountCreated;
  const submitted = cabinet ? cabinetDone : draft.submitted;
  const done = hasAccount ? [...new Set([1, ...draft.done])] : draft.done;
  // An account that exists cannot be changed here: only the store is left to send.
  const minStep = hasAccount ? 2 : 1;
  const requested = Number(params.get("step")) || 1;
  // Never past the first unfinished step (a shared or stale link cannot skip ahead).
  const step = Math.min(Math.max(requested, minStep), firstOpenStep(done), STEPS);
  const titles = STEP_KEYS.map((n) => t(`steps.${n}.title`));

  // Move focus to the new step's heading so screen readers start there.
  const lastStep = useRef(step);
  useEffect(() => {
    if (lastStep.current === step) return;
    lastStep.current = step;
    // After the router has finished its own focus and scroll handling.
    const timer = setTimeout(() => headingRef.current?.focus({ preventScroll: false }), 60);
    return () => clearTimeout(timer);
  }, [step]);

  if (!hydrated) {
    return (
      <div className="flex flex-col gap-6" aria-busy="true" aria-label={t("loading")}>
        <Skeleton className="h-8 w-full" />
        <Skeleton className="h-80 w-full rounded-lg" />
      </div>
    );
  }
  if (submitted) return <SellerDone draft={draft} cabinet={cabinet} models={models} />;

  const err = (key: string | undefined) => {
    if (!key) return undefined;
    // The backend's own sentence (already in the page language) is shown as it is.
    if (isMessage(key)) return key;
    if (key === "passwordShort") return ta("errors.passwordShort", { min: PASSWORD_MIN });
    // Keys come from the zod schemas; unknown ones fall back to a generic message.
    const k = `errors.${key}` as "errors.server";
    if (t.has(k as "errors.phoneInvalid")) return t(k as "errors.phoneInvalid");
    if (ta.has(k)) return ta(k);
    return ta("errors.server");
  };

  // In the cabinet there is no store yet, so a draft finished by an earlier sign-up is open again:
  // a finished one keeps no address, VOEN or phone (#577).
  const update = (fn: (d: SellerDraft) => SellerDraft) =>
    sellerDraft.update((d) => fn(cabinet ? { ...d, submitted: false } : d));
  const goTo = (n: number) => {
    setErrors({});
    if (!cabinet) router.push(`/sell?step=${n}`, { scroll: false });
  };

  function fail(errs: FieldErrors) {
    setErrors(errs);
    requestAnimationFrame(() => {
      const field = formRef.current?.querySelector<HTMLElement>(
        "[aria-invalid=true], fieldset[aria-describedby]",
      );
      // Without a wrong field the reason is above the form, out of sight from the button (#569).
      (field ?? alertRef.current)?.focus();
    });
  }

  async function submit() {
    if (!hasAccount && !password) {
      update((d) => ({ ...d, done: d.done.filter((n) => n !== 1) }));
      goTo(1);
      setErrors({ password: "passwordLost" });
      return;
    }
    setPending(true);
    try {
      if (hasAccount) {
        const result = await sendJson<ApplyResult>("POST", "/api/merchant/store", { store });
        if (result.ok) received(result.data);
        else fail(result.errors.form ? result.errors : { form: "server" });
        return;
      }
      const result = await postAuth("/api/auth/seller", {
        account: { ...draft.account, password },
        store,
      });
      if (!result.ok || !result.application) {
        fail(!result.ok && result.errors.form ? result.errors : { form: "server" });
        return;
      }
      setPassword("");
      received(result.application);
    } catch {
      fail({ form: "network" });
    } finally {
      setPending(false);
    }
  }

  /** Shows what the API kept (#533): the last screen only when the store is really there. */
  function received(result: ApplyResult) {
    if (!result.storeSaved) {
      update((d) => ({ ...d, accountCreated: true }));
      return fail(result.errors ?? { form: "server" });
    }
    // A model that left the library since is not sent: the API would refuse all of them.
    const picked = sellerDraft.get().models.filter((id) => models.some((m) => m.id === id));
    update((d) => ({ ...d, accountCreated: true, done: [1, 2], submitted: true, models: [] }));
    if (picked.length > 0) void saveModels(picked);
    if (cabinet) setCabinetDone(true);
    else router.replace("/sell", { scroll: true });
  }

  /** The store is there whatever happens here: a failure brings the picker to the last screen. */
  async function saveModels(modelIds: number[]) {
    const result = await sendJson("PUT", "/api/merchant/ai/store-models", { modelIds });
    if (!result.ok) sellerDraft.update((d) => ({ ...d, models: modelIds }));
  }

  function onNext(e: FormEvent) {
    e.preventDefault();
    if (step === 1) {
      const r = accountStep.safeParse({ ...draft.account, password });
      if (!r.success) return fail(fieldErrors(r.error));
      const phone = normalizePhone(draft.account.phone) ?? draft.account.phone;
      update((d) => ({
        ...d,
        account: { ...d.account, phone },
        // Most stores use one number: it is filled in, and the seller changes it if needed.
        store: {
          ...d.store,
          whatsapp:
            !d.store.whatsapp || sameNumber(d.store.whatsapp, d.account.phone)
              ? phone
              : d.store.whatsapp,
        },
        done: [...new Set([...d.done, 1])],
      }));
      return goTo(2);
    }
    const r = storeStep.safeParse(store);
    if (!r.success) return fail(fieldErrors(r.error));
    void submit();
  }

  const a = draft.account;
  const s = draft.store;
  const fashionOnly = s.sellerKind === "FASHION";
  // The last digit of a VOEN says whose it is (#469), so the legal form is asked only without one.
  const store = isTaxId(s.taxId) ? { ...s, legalType: taxIdLegalType(s.taxId) } : s;
  const setAccount = (patch: Partial<SellerDraft["account"]>) =>
    update((d) => ({ ...d, account: { ...d.account, ...patch } }));
  // A corrected account number also corrects the WhatsApp number that was copied from it (#568).
  const setPhone = (phone: string) =>
    update((d) => ({
      ...d,
      account: { ...d.account, phone },
      store: sameNumber(d.store.whatsapp, d.account.phone)
        ? { ...d.store, whatsapp: phone }
        : d.store,
    }));
  const setStore = (patch: Partial<SellerDraft["store"]>) =>
    update((d) => ({ ...d, store: { ...d.store, ...patch } }));

  const form = (
    <div className="flex min-w-0 flex-col gap-6">
      {!cabinet && (
        <>
          <Stepper
            steps={titles}
            current={step}
            done={done.filter((n) => n >= minStep || n < step)}
            onSelect={goTo}
            label={t("progress")}
            doneLabel={t("stepDone")}
          />
          <p className="sr-only" aria-live="polite">
            {t("stepStatus", { step, total: STEPS, title: titles[step - 1] })}
          </p>
        </>
      )}

      <form
        ref={formRef}
        noValidate
        onSubmit={onNext}
        className="flex flex-col gap-6 rounded-lg border bg-card p-5 sm:p-8"
      >
        <div className="flex flex-col gap-1">
          {!cabinet && (
            <p className="text-sm text-muted-foreground">{t("stepOf", { step, total: STEPS })}</p>
          )}
          <h2 ref={headingRef} tabIndex={-1} className="text-2xl outline-none">
            {titles[step - 1]}
          </h2>
          <p className="text-sm text-muted-foreground">{t(`steps.${STEP_KEYS[step - 1]}.intro`)}</p>
        </div>

        {draft.accountCreated && !cabinet && (
          <p role="status" className="rounded-md border p-3 text-sm">
            {t("partial.store")}
          </p>
        )}
        {errors.form && (
          <p
            ref={alertRef}
            tabIndex={-1}
            role="alert"
            className="scroll-mt-28 rounded-md border border-destructive/40 p-3 text-sm text-destructive"
          >
            {err(errors.form)}
            {hasAccount && errors.form === "sessionExpired" && (
              <>
                {" "}
                <Link href="/login?next=/merchant" className="link-underline font-medium">
                  {t("partial.signIn")}
                </Link>
              </>
            )}
          </p>
        )}

        {step === 1 && (
          <div className="grid gap-5 sm:grid-cols-2">
            <TextField
              id="s-name"
              label={t("fields.name")}
              autoComplete="name"
              placeholder={t("examples.name")}
              value={a.name}
              onChange={(e) => setAccount({ name: e.target.value })}
              error={err(errors.name)}
            />
            <TextField
              id="s-phone"
              label={t("fields.phone")}
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              placeholder="050 123 45 67"
              value={a.phone}
              onChange={(e) => setPhone(e.target.value)}
              error={err(errors.phone)}
              hint={t("hints.phone")}
            />
            <PasswordField
              id="s-password"
              label={t("fields.password")}
              showLabel={ta("showPassword")}
              hideLabel={ta("hidePassword")}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              error={err(errors.password)}
              hint={ta("hints.password", { min: PASSWORD_MIN })}
              className="sm:col-span-2"
            />
          </div>
        )}

        {step === 2 && (
          <div className="grid gap-5 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <RadioGroupField
                id="s-kind"
                label={t("sellerKind.question")}
                value={s.sellerKind ?? "PRECIOUS"}
                onChange={(v) => setStore({ sellerKind: v as NonNullable<typeof s.sellerKind> })}
                error={err(errors.sellerKind)}
                options={(["PRECIOUS", "FASHION", "MIXED"] as const).map((k) => ({
                  value: k,
                  label: t(`sellerKind.${k}`),
                  hint: t(`sellerKind.${k}Hint`),
                }))}
              />
            </div>
            <TextField
              id="s-store"
              label={t("fields.storeName")}
              autoComplete="organization"
              placeholder={t("examples.storeName")}
              value={s.storeName}
              onChange={(e) => setStore({ storeName: e.target.value })}
              error={err(errors.storeName)}
            />
            <TextField
              id="s-whatsapp"
              label={t("fields.whatsapp")}
              type="tel"
              inputMode="tel"
              placeholder="050 123 45 67"
              value={s.whatsapp}
              onChange={(e) => setStore({ whatsapp: e.target.value })}
              error={err(errors.whatsapp)}
              hint={t("hints.whatsappSignup")}
            />
            <SelectField
              id="s-city"
              label={t("fields.city")}
              placeholder={t("choose")}
              options={CITIES.map((c) => ({ value: c, label: c }))}
              value={s.city}
              onChange={(e) => setStore({ city: e.target.value })}
              error={err(errors.city)}
            />
            <TextField
              id="s-address"
              label={t("fields.address")}
              autoComplete="street-address"
              placeholder={t("examples.address")}
              value={s.address}
              onChange={(e) => setStore({ address: e.target.value })}
              error={err(errors.address)}
            />
            <TextField
              id="s-tax"
              label={t("fields.taxId")}
              optional={fashionOnly ? t("optional") : undefined}
              inputMode="numeric"
              maxLength={10}
              placeholder="1234567802"
              value={s.taxId}
              onChange={(e) => setStore({ taxId: e.target.value.replace(/\D/g, "") })}
              error={err(errors.taxId)}
              hint={fashionOnly ? t("hints.taxIdFashion") : t("hints.taxId")}
              className="sm:col-span-2"
            />
            {fashionOnly && !s.taxId && (
              <div className="sm:col-span-2">
                <RadioGroupField
                  id="s-legal"
                  label={t("fields.legalType")}
                  value={s.legalType}
                  onChange={(v) => setStore({ legalType: v as (typeof LEGAL_TYPES)[number] })}
                  error={err(errors.legalType)}
                  options={LEGAL_TYPES.map((v) => ({ value: v, label: t(`legal.${v}`) }))}
                />
              </div>
            )}
            <div className="flex flex-col gap-1 sm:col-span-2">
              <label htmlFor="s-code" className="flex items-start gap-3 text-sm">
                <input
                  id="s-code"
                  type="checkbox"
                  checked={s.codeAccepted}
                  onChange={(e) => setStore({ codeAccepted: e.target.checked })}
                  aria-invalid={errors.codeAccepted ? true : undefined}
                  aria-describedby={errors.codeAccepted ? "s-code-error" : undefined}
                  className="mt-0.5 size-5 shrink-0 accent-primary"
                />
                <span>
                  {t.rich("fields.codeAccepted", {
                    link: (chunks) => (
                      <Link
                        href="/verified#code"
                        target="_blank"
                        rel="noopener"
                        className="link-underline font-medium"
                      >
                        {chunks}
                      </Link>
                    ),
                    terms: (chunks) => (
                      <Link
                        href="/legal/sellers"
                        target="_blank"
                        rel="noopener"
                        className="link-underline font-medium"
                      >
                        {chunks}
                      </Link>
                    ),
                  })}
                </span>
              </label>
              {errors.codeAccepted && (
                <p id="s-code-error" className="text-sm text-destructive">
                  {err(errors.codeAccepted)}
                </p>
              )}
            </div>
          </div>
        )}

        <div className="flex flex-col-reverse gap-3 border-t pt-5 sm:flex-row sm:items-center sm:justify-between">
          {step > minStep ? (
            <Button type="button" variant="ghost" onClick={() => goTo(step - 1)}>
              <ArrowLeft aria-hidden />
              {t("back")}
            </Button>
          ) : (
            <span />
          )}
          <Button type="submit" size="lg" className="h-11" disabled={pending}>
            {pending && <Loader2 aria-hidden className="animate-spin" />}
            {step === STEPS ? t("finish") : t("next")}
            {step < STEPS && <ArrowRight aria-hidden />}
          </Button>
        </div>
      </form>
      {!hasAccount && <p className="text-xs text-muted-foreground">{t("draftNote")}</p>}
      {!cabinet && hasAccount && (
        <button
          type="button"
          onClick={() => sellerDraft.clear()}
          className="self-center text-xs text-muted-foreground underline-offset-2 hover:underline"
        >
          {t("done.startOver")}
        </button>
      )}
    </div>
  );
  if (models.length === 0) return form;

  return (
    <div className="@container" data-models>
      <div className="grid gap-6 @4xl:grid-cols-[minmax(0,1fr)_21rem] @4xl:items-start @4xl:gap-8">
        {form}
        <aside
          aria-labelledby="s-models"
          className="flex min-w-0 flex-col gap-4 rounded-lg border bg-card p-5"
        >
          <div className="flex flex-col gap-1">
            <h2 id="s-models" className="text-2xl">
              {t("models.title")}
            </h2>
            <p className="text-sm text-muted-foreground">
              {t("models.optional")}. {t("models.hint")}
            </p>
          </div>
          <ModelPicker
            models={models}
            picked={draft.models}
            onChange={(ids) => update((d) => ({ ...d, models: ids }))}
            title={t("models.title")}
          />
        </aside>
      </div>
    </div>
  );
}

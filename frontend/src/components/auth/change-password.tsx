"use client";

import { KeyRound, Loader2 } from "lucide-react";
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
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/ui/password-input";
import { usePathname, useRouter } from "@/i18n/navigation";
import { isMessage } from "@/lib/api/problem";
import {
  changePasswordSchema,
  fieldErrors,
  PASSWORD_MIN,
  type FieldErrors,
} from "@/lib/auth/schemas";
import { sendJson } from "@/lib/merchant/client";
import { notices } from "@/lib/notice";

const FIELDS = ["currentPassword", "newPassword", "confirm"] as const;
const EMPTY = { currentPassword: "", newPassword: "", confirm: "" };
const ERRORS = [
  "required",
  "passwordShort",
  "passwordLong",
  "passwordLetter",
  "passwordDigit",
  "passwordMismatch",
  "unavailable",
  "sessionExpired",
  "rateLimited",
  "network",
] as const;

/**
 * The button that changes the signed-in user's password (#491), on the account page and in the
 * store profile. Every session ends afterwards, so the visitor signs in with the new password.
 */
export function ChangePassword() {
  const t = useTranslations("PasswordChange");
  const router = useRouter();
  const pathname = usePathname();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState(EMPTY);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [busy, setBusy] = useState(false);
  const [unsaved, setUnsaved] = useState(false);

  const message = (code: string) => {
    if (isMessage(code)) return code;
    const known = ERRORS.find((k) => k === code);
    return known ? t(`errors.${known}`, { min: PASSWORD_MIN }) : t("errors.server");
  };

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const parsed = changePasswordSchema.safeParse(values);
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    setBusy(true);
    setErrors({});
    const res = await sendJson("POST", "/api/auth/account/password", parsed.data);
    setBusy(false);
    if (!res.ok) return setErrors(res.errors);
    setValues(EMPTY);
    setOpen(false);
    notices.show(t("done"));
    router.replace(`/login?next=${encodeURIComponent(pathname)}`);
    router.refresh();
  }

  const formError = !FIELDS.some((f) => errors[f]) && errors.form;

  return (
    <section aria-labelledby={`${id}-title`} className="flex flex-col gap-3 rounded-lg border p-5">
      <h2 id={`${id}-title`} className="text-xl">
        {t("title")}
      </h2>
      <p className="text-sm text-muted-foreground">{t("intro")}</p>
      <Button
        type="button"
        variant="outline"
        className="h-11 self-start"
        onClick={() => {
          setValues(EMPTY);
          setErrors({});
          // The page is left afterwards, and with it what another form on it has not saved (#493).
          setUnsaved(document.querySelector("form[data-unsaved]") !== null);
          setOpen(true);
        }}
      >
        <KeyRound aria-hidden />
        {t("button")}
      </Button>
      <Dialog open={open} onOpenChange={(o) => !busy && setOpen(o)}>
        {open && (
          <DialogContent closeLabel={t("cancel")}>
            <DialogHeader>
              <DialogTitle>{t("button")}</DialogTitle>
              <DialogDescription>{t("note")}</DialogDescription>
            </DialogHeader>
            {unsaved && (
              <p className="rounded-md border border-destructive p-3 text-sm">{t("unsaved")}</p>
            )}
            <form noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
              {formError && (
                <p role="alert" className="text-sm text-destructive">
                  {message(formError)}
                </p>
              )}
              {FIELDS.map((f) => {
                const fieldId = `${id}-${f}`;
                const error = errors[f];
                const hint = f === "newPassword";
                return (
                  <div key={f} className="flex flex-col gap-2">
                    <Label htmlFor={fieldId}>{t(f)}</Label>
                    <PasswordInput
                      id={fieldId}
                      showLabel={t(`showOf.${f}`)}
                      hideLabel={t(`hideOf.${f}`)}
                      autoComplete={f === "currentPassword" ? "current-password" : "new-password"}
                      value={values[f]}
                      onChange={(e) => setValues((v) => ({ ...v, [f]: e.target.value }))}
                      aria-invalid={error ? true : undefined}
                      aria-describedby={
                        [error && `${fieldId}-error`, hint && `${fieldId}-hint`]
                          .filter(Boolean)
                          .join(" ") || undefined
                      }
                    />
                    {hint && (
                      <p id={`${fieldId}-hint`} className="text-xs text-muted-foreground">
                        {t("hint", { min: PASSWORD_MIN })}
                      </p>
                    )}
                    {error && (
                      <p id={`${fieldId}-error`} role="alert" className="text-sm text-destructive">
                        {message(error)}
                      </p>
                    )}
                  </div>
                );
              })}
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() => setOpen(false)}
                >
                  {t("cancel")}
                </Button>
                <Button type="submit" disabled={busy} aria-busy={busy}>
                  {busy && <Loader2 aria-hidden className="animate-spin" />}
                  {t("submit")}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        )}
      </Dialog>
    </section>
  );
}

"use client";

import { Loader2 } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { Label } from "@/components/ui/label";
import { useRouter } from "@/i18n/navigation";
import { postAuth } from "@/lib/auth/actions";
import { leaveTo } from "@/lib/auth/leave";
import {
  fieldErrors,
  forgotSchema,
  loginSchema,
  registerSchema,
  resetSchema,
  type FieldErrors,
} from "@/lib/auth/schemas";
import { homeFor, safeNext } from "@/lib/auth/session";
import { isMessage } from "@/lib/api/problem";

type Kind = "login" | "register" | "forgot" | "reset";

const FIELDS: Record<Kind, readonly ("name" | "login" | "email" | "password" | "confirm")[]> = {
  login: ["login", "password"],
  register: ["name", "email", "password", "confirm"],
  forgot: ["email"],
  reset: ["password", "confirm"],
};
const SCHEMA = {
  login: loginSchema,
  register: registerSchema,
  forgot: forgotSchema,
  reset: resetSchema,
};
const ENDPOINT = {
  login: "/api/auth/login",
  register: "/api/auth/register",
  forgot: null,
  reset: null,
};
const AUTOCOMPLETE = {
  name: "name",
  login: "username",
  email: "email",
  password: {
    login: "current-password",
    register: "new-password",
    forgot: "off",
    reset: "new-password",
  },
  confirm: "new-password",
} as const;

export type AuthFormLabels = {
  fields: Record<string, string>;
  /** Shown under a field before any error, e.g. password rules. */
  hints: Record<string, string>;
  errors: Record<string, string>;
  submit: string;
  pending: string;
  showPassword: string;
  hidePassword: string;
  /** The same button of the repeated password: two buttons need two names (#493). */
  showConfirm: string;
  hideConfirm: string;
  /** Shown in place of the form once onValid succeeds (forgot-password). */
  sentNotice?: string;
};

/**
 * Login, register, forgot-password and new-password forms. zod runs in the browser for instant
 * feedback and again in the route handler. Errors sit under each field, the first
 * invalid field gets focus, and the password is never logged or stored here.
 *
 * Forms without their own sign-in route (forgot, reset) pass onValid: it gets the checked
 * values and answers errors to show, or null when done (then sentNotice, if any, replaces
 * the form).
 */
export function AuthForm({
  kind,
  labels,
  next,
  onValid,
}: {
  kind: Kind;
  labels: AuthFormLabels;
  next?: string;
  onValid?: (data: Record<string, string>) => Promise<FieldErrors | null>;
}) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);
  const fields = FIELDS[kind];
  const msg = (key: string | undefined) =>
    key ? (labels.errors[key] ?? (isMessage(key) ? key : labels.errors.server)) : "";

  function focusFirstError(errs: FieldErrors) {
    const first = fields.find((f) => errs[f]);
    if (first) formRef.current?.querySelector<HTMLInputElement>(`[name="${first}"]`)?.focus();
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = Object.fromEntries(
      fields.map((f) => [f, String(new FormData(e.currentTarget).get(f) ?? "")]),
    );
    const parsed = SCHEMA[kind].safeParse(data);
    if (!parsed.success) {
      const errs = fieldErrors(parsed.error);
      setErrors(errs);
      focusFirstError(errs);
      return;
    }
    setErrors({});
    const endpoint = ENDPOINT[kind];
    setPending(true);
    try {
      if (!endpoint) {
        const errs = onValid ? await onValid(data) : null;
        if (errs) {
          setErrors(errs);
          focusFirstError(errs);
        } else setSent(true);
        return;
      }
      const result = await postAuth(endpoint, data);
      if (result.ok) {
        void leaveTo(router, safeNext(next) ?? homeFor(result.session.role));
        return;
      }
      setErrors(result.errors);
      focusFirstError(result.errors);
    } catch {
      setErrors({ form: "network" });
    } finally {
      setPending(false);
    }
  }

  if (sent && labels.sentNotice) {
    return (
      <p role="status" className="rounded-lg border bg-card p-4 text-sm">
        {labels.sentNotice}
      </p>
    );
  }

  return (
    <form ref={formRef} noValidate onSubmit={onSubmit} className="flex flex-col gap-5">
      {errors.form && (
        <p
          role="alert"
          className="rounded-md border border-destructive/40 p-3 text-sm text-destructive"
        >
          {msg(errors.form)}
        </p>
      )}
      {fields.map((f) => {
        const id = `${kind}-${f}`;
        const error = errors[f];
        const hint = labels.hints[f];
        const isPassword = f === "password" || f === "confirm";
        const describedBy = [error && `${id}-error`, hint && `${id}-hint`]
          .filter(Boolean)
          .join(" ");
        const common = {
          id,
          name: f,
          autoComplete: f === "password" ? AUTOCOMPLETE.password[kind] : AUTOCOMPLETE[f],
          autoCapitalize: f === "name" ? "words" : "none",
          spellCheck: false,
          required: true,
          "aria-invalid": error ? true : undefined,
          "aria-describedby": describedBy || undefined,
        };
        return (
          <div key={f} className="flex flex-col gap-2">
            <Label htmlFor={id}>{labels.fields[f]}</Label>
            {isPassword ? (
              <PasswordInput
                {...common}
                showLabel={f === "confirm" ? labels.showConfirm : labels.showPassword}
                hideLabel={f === "confirm" ? labels.hideConfirm : labels.hidePassword}
              />
            ) : (
              <Input
                {...common}
                type={f === "email" ? "email" : "text"}
                inputMode={f === "email" ? "email" : undefined}
                className="h-11"
              />
            )}
            {hint && (
              <p id={`${id}-hint`} className="text-xs text-muted-foreground">
                {hint}
              </p>
            )}
            {error && (
              <p id={`${id}-error`} className="text-sm text-destructive">
                {msg(error)}
              </p>
            )}
          </div>
        );
      })}
      <Button type="submit" size="lg" className="h-11 text-base" disabled={pending}>
        {pending && <Loader2 aria-hidden className="animate-spin" />}
        {pending ? labels.pending : labels.submit}
      </Button>
    </form>
  );
}

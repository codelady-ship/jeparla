"use client";

import { Loader2, Pencil } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { PasswordInput } from "@/components/ui/password-input";
import { Link, useRouter } from "@/i18n/navigation";
import { postAuth } from "@/lib/auth/actions";
import { useSession } from "@/lib/auth/client";
import { PASSWORD_MIN } from "@/lib/auth/schemas";
import { sendJson } from "@/lib/merchant/client";
import { onForget, timesForgotten } from "@/lib/merchant/chat/forget";
import { cleanMessage } from "@/lib/merchant/chat/understand";
import type { ApplyResult } from "@/lib/seller/apply";
import {
  checkStore,
  forgetSignup,
  keepSignup,
  keptSignup,
  nextStep,
  NO_TAX_ID,
  readSignup,
  SIGNUP_STEPS,
  toStore,
  type SignupAnswers,
  type SignupStep,
} from "@/lib/seller/chat";
import { CITIES } from "@/lib/seller/cities";
import { accountStep, LEGAL_TYPES } from "@/lib/seller/schemas";
import { dropInviteToken, inviteAnswers, takeInviteToken } from "@/lib/samples/invite";
import { SELLER_KINDS } from "@/types/merchant";
import type { SampleInvite } from "@/types/sample";
import { Composer } from "./composer";
import { InvitedProducts } from "./invited-products";
import { Bubble, ChatFrame, Chips, type ChipOption } from "./frame";
import { useErrorText } from "./use-error-text";

const REVIEW = ["kind", "storeName", "city", "address", "taxId", "legalType", "whatsapp"] as const;

const never = () => () => {};
/** False on the server and while hydrating: what this browser kept is read only after that. */
const useInBrowser = () =>
  useSyncExternalStore(
    never,
    () => true,
    () => false,
  );

/**
 * Account and store in one chat (#611), one question at a time, with the form's rules. The account is made right after
 * the password, so an interrupted sign-up goes on in the cabinet.
 */
export function SignupChat(props: { hasAccount?: boolean; phone?: string }) {
  // The key makes the chat start again with what the browser kept, and empty after a sign-out: the page keeps its
  // state while another one is open.
  const inBrowser = useInBrowser();
  const forgotten = useSyncExternalStore(onForget, timesForgotten, () => 0);
  return (
    <Signup key={`${inBrowser}:${forgotten}`} {...props} kept={inBrowser ? keptSignup() : {}} />
  );
}

function Signup({
  hasAccount: signedIn = false,
  phone,
  kept,
}: {
  hasAccount?: boolean;
  phone?: string;
  kept: SignupAnswers;
}) {
  const t = useTranslations("Chat");
  const ts = useTranslations("Chat.signup");
  const terms = useTranslations("Sell.fields");
  const errorText = useErrorText();
  const router = useRouter();
  const session = useSession();
  const [answers, setAnswers] = useState<SignupAnswers>({ ...kept, ...(phone && { phone }) });
  const [hasAccount, setHasAccount] = useState(signedIn);
  const [editing, setEditing] = useState<SignupStep | null>(null);
  const [error, setError] = useState("");
  /** The answer that was not taken, shown above the reason. */
  const [refused, setRefused] = useState("");
  const [pending, setPending] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [opened, setOpened] = useState(false);
  const [password, setPassword] = useState("");
  const passwordInput = useRef<HTMLInputElement>(null);
  /** The page prepared for this store (#646), and what it already said about it. */
  const [invite, setInvite] = useState<{ page: SampleInvite; answers: SignupAnswers } | null>(null);
  const [linkGone, setLinkGone] = useState(false);
  const linkToken = useRef<string | undefined>(undefined);

  useEffect(() => {
    const link = takeInviteToken();
    if (!link) return;
    linkToken.current = link.token;
    let left = false;
    void sendJson<SampleInvite>("POST", "/api/samples/invite", { token: link.token }).then((r) => {
      if (left) return;
      if (!r.ok) {
        // Offline or a busy server: the link still goes with the store, only the page is not shown.
        if (r.status !== 404) return;
        linkToken.current = undefined;
        dropInviteToken();
        return setLinkGone(true);
      }
      const known = inviteAnswers(r.data);
      setInvite({ page: r.data, answers: known });
      // Opened from the link: the page's own values. Loaded again: what the seller has changed since stays.
      setAnswers((a) => (link.fresh ? { ...a, ...known } : { ...known, ...a }));
    });
    return () => {
      left = true;
    };
  }, []);

  // A seller who is signed in already goes on in the cabinet.
  const already =
    !hasAccount && !pending && session.status === "ready" && session.session?.role === "MERCHANT";
  useEffect(() => {
    if (already) router.replace("/merchant/chat");
  }, [already, router]);

  const step = editing ?? nextStep(answers, hasAccount);
  useEffect(() => {
    if (step === "password") passwordInput.current?.focus();
  }, [step]);

  const say = (key: string) => {
    if (key === "kindAgain" || key === "addressNeeded") return ts(key);
    return errorText(key);
  };

  function answer(raw: string) {
    if (step === "review" || step === "password") return;
    const read = readSignup(step, raw, answers);
    if ("error" in read) {
      setRefused(cleanMessage(raw));
      return setError(read.error);
    }
    setRefused("");
    // A new phone of the account is also the store's number, unless another one was given.
    const next = { ...answers, ...read.answers };
    setAnswers(next);
    keepSignup(next);
    setError("");
    setEditing(null);
    document.querySelector<HTMLElement>("[role=log]")?.focus({ preventScroll: true });
  }

  async function createAccount() {
    setRefused("");
    const checked = accountStep.shape.password.safeParse(password);
    if (!checked.success) return setError(checked.error.issues[0].message);
    setPending(true);
    setError("");
    const result = await postAuth("/api/auth/seller/account", {
      name: answers.name,
      phone: answers.phone,
      password,
    }).catch(() => ({ ok: false as const, errors: { form: "network" } as Record<string, string> }));
    setPending(false);
    if (result.ok) {
      setPassword("");
      setHasAccount(true);
      return;
    }
    const { errors } = result;
    if (errors.phone) setEditing("phone");
    else if (errors.name) setEditing("name");
    setError(errors.phone ?? errors.name ?? errors.password ?? errors.form ?? "server");
  }

  async function openStore() {
    setRefused("");
    const checked = checkStore(answers, accepted);
    if (!checked.success) {
      const issue = checked.error.issues[0];
      const field = String(issue.path[0]);
      if ((SIGNUP_STEPS as readonly string[]).includes(field)) setEditing(field as SignupStep);
      return setError(issue.message);
    }
    setPending(true);
    setError("");
    const result = await sendJson<ApplyResult>("POST", "/api/merchant/store", {
      store: toStore(answers, accepted),
      sampleToken: linkToken.current,
    });
    setPending(false);
    if (result.ok && result.data.storeSaved) {
      dropInviteToken();
      forgetSignup();
      setOpened(true);
      if (signedIn) router.refresh();
      else router.replace("/merchant/chat");
      return;
    }
    const errors = (result.ok ? result.data.errors : result.errors) ?? { form: "server" };
    if (errors.sampleToken) {
      linkToken.current = undefined;
      dropInviteToken();
      setInvite(null);
      return setLinkGone(true);
    }
    const field = SIGNUP_STEPS.find((s) => errors[s]);
    if (field) setEditing(field);
    setError(field ? errors[field] : (errors.form ?? Object.values(errors)[0] ?? "server"));
  }

  const question = (s: SignupStep) => {
    switch (s) {
      case "name":
        return invite ? ts("sample.name") : ts("hello");
      case "password":
        return ts("password", { min: PASSWORD_MIN });
      case "taxId":
        return ts("taxIdOptional");
      case "phone":
      case "whatsapp": {
        const ask = ts(s === "phone" ? "phone" : "whatsappAsk");
        const number = invite?.page.whatsapp;
        return number ? `${ask} ${ts("sample.phoneHint", { number })}` : ask;
      }
      default:
        return ts(s);
    }
  };
  const shown = (s: Exclude<SignupStep, "password">): string => {
    const value = answers[s] ?? "";
    if (s === "kind") return value && ts(`kinds.${value as "PRECIOUS"}`);
    if (s === "legalType") return value && ts(`legalTypes.${value as "COMPANY"}`);
    return value === NO_TAX_ID ? ts("noTaxId") : value;
  };
  const chips = (): ChipOption[] => {
    switch (step) {
      case "kind":
        return SELLER_KINDS.map((k) => ({ value: k, label: ts(`kinds.${k}`) }));
      case "city":
        return CITIES.map((c) => ({ value: c, label: c }));
      case "taxId":
        return [{ value: NO_TAX_ID, label: ts("noTaxId"), quiet: true }];
      case "legalType":
        return LEGAL_TYPES.map((l) => ({ value: l, label: ts(`legalTypes.${l}`) }));
      default:
        return [];
    }
  };

  // The answers so far, as a conversation. A page opened again shows what the browser kept.
  const said = SIGNUP_STEPS.filter((s) => {
    if (s === "password") return hasAccount && !signedIn;
    if (signedIn && (s === "name" || s === "phone")) return false;
    if (s === "legalType" && answers.taxId !== NO_TAX_ID) return false;
    // What the prepared page said is not the seller's answer: it waits in the check at the end.
    if (invite && answers[s] === invite.answers[s] && answers[s]) return false;
    return s !== step && Boolean(answers[s]);
  });
  const greeting = !invite && !signedIn && step !== "name" && !answers.name;

  const code = (href: string) =>
    function CodeLink(chunks: React.ReactNode) {
      return (
        <Link href={href} target="_blank" rel="noopener" className="link-underline font-medium">
          {chunks}
        </Link>
      );
    };

  const lines = REVIEW.filter((s) => s !== "legalType" || answers.taxId === NO_TAX_ID);
  return (
    <ChatFrame
      title={t("signupTitle")}
      backHref={signedIn ? "/merchant" : "/sell"}
      backLabel={t("back")}
      logLabel={t("log")}
      asideLabel={ts("aside")}
      aside={
        <div className="flex flex-col gap-4">
          <h2 className="text-xl">{ts("aside")}</h2>
          <dl className="flex flex-col divide-y">
            {lines.map((s) => {
              const value = s === "whatsapp" ? (answers.whatsapp ?? answers.phone) : shown(s);
              return (
                <div key={s} className="flex flex-col py-2.5 wrap-anywhere first:pt-0">
                  <dt className="text-xs text-muted-foreground">
                    {s === "whatsapp" ? ts("whatsapp") : ts(`fields.${s}`)}
                  </dt>
                  <dd className={value ? "font-medium" : "text-muted-foreground"}>
                    {value || t("card.missing")}
                  </dd>
                </div>
              );
            })}
          </dl>
        </div>
      }
      scrollKey={`${invite !== null}:${linkGone}:${step}:${error}:${refused}:${opened}:${hasAccount}`}
      actions={
        <Link
          href={signedIn ? "/merchant" : "/sell#start"}
          className={buttonVariants({ variant: "ghost", className: "h-11 px-3" })}
        >
          {t("form")}
        </Link>
      }
      composer={
        step === "password" ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void createAccount();
            }}
            className="flex items-start gap-2"
          >
            {/* Password managers pair the new password with the phone, which is the login. */}
            <input
              type="text"
              name="username"
              autoComplete="username"
              value={answers.phone ?? ""}
              readOnly
              hidden
            />
            <div className="min-w-0 flex-1">
              <PasswordInput
                ref={passwordInput}
                id="chat-password"
                name="password"
                aria-label={ts("passwordLabel")}
                placeholder={ts("passwordLabel")}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                showLabel={ts("passwordShow")}
                hideLabel={ts("passwordHide")}
                className="text-base md:text-base"
              />
            </div>
            <Button
              type="submit"
              disabled={pending || !password}
              className="h-11 px-4 text-[0.9375rem]"
            >
              {pending && <Loader2 aria-hidden className="animate-spin" />}
              {ts("create")}
            </Button>
          </form>
        ) : step === "review" ? undefined : (
          <Composer
            key={step}
            photos={false}
            onSend={answer}
            inputMode={
              step === "phone" || step === "whatsapp"
                ? "tel"
                : step === "taxId"
                  ? "numeric"
                  : "text"
            }
            autoComplete={
              step === "name" ? "name" : step === "phone" || step === "whatsapp" ? "tel" : "off"
            }
            placeholder={step === "phone" || step === "whatsapp" ? "050 000 00 00" : undefined}
          />
        )
      }
    >
      {linkGone && <Bubble who={t("bot")}>{ts("sample.linkGone")}</Bubble>}
      {invite && (
        <Bubble who={t("bot")} wide>
          <div className="flex flex-col gap-2">
            <p>
              {ts("sample.hello", { store: invite.page.name, count: invite.page.productCount })}
            </p>
            {invite.page.products.length > 0 && (
              <InvitedProducts
                products={invite.page.products}
                sellerKind={invite.page.sellerKind}
              />
            )}
            <p>{ts.rich("sample.look", { page: code(`/stores/${invite.page.slug}`) })}</p>
          </div>
        </Bubble>
      )}
      {greeting && <Bubble who={t("bot")}>{ts("hello")}</Bubble>}
      {said.map((s) => (
        <div key={s} className="flex flex-col gap-2">
          <Bubble who={t("bot")}>{question(s)}</Bubble>
          <Bubble mine who={t("you")}>
            <p className="break-words">{s === "password" ? ts("passwordSet") : shown(s)}</p>
          </Bubble>
          {s === "password" && <Bubble who={t("bot")}>{ts("accountReady")}</Bubble>}
        </div>
      ))}
      {step !== "review" ? (
        <>
          <Bubble who={t("bot")}>{question(step)}</Bubble>
          <Chips label={question(step)} options={chips()} onPick={(o) => answer(o.value)} />
          {step === "phone" && !hasAccount && (
            <Link
              href="/login?next=/merchant/chat"
              className={buttonVariants({
                variant: "ghost",
                className: "h-11 self-start px-3 text-muted-foreground",
              })}
            >
              {ts("haveAccount")}
            </Link>
          )}
        </>
      ) : opened ? (
        <Bubble who={t("bot")}>{ts("opened")}</Bubble>
      ) : (
        <Bubble who={t("bot")} wide>
          <div className="flex flex-col gap-2 py-1">
            <p>{ts("check")}</p>
            <ul className="-mx-2 flex flex-col">
              {lines.map((s) => {
                const label = s === "whatsapp" ? ts("whatsapp") : ts(`fields.${s}`);
                const value =
                  s === "whatsapp" ? (answers.whatsapp ?? answers.phone ?? "") : shown(s);
                return (
                  <li key={s}>
                    <button
                      type="button"
                      onClick={() => setEditing(s)}
                      aria-label={ts("change", { field: label, value })}
                      className="flex min-h-11 w-full items-center gap-2 rounded-lg px-2 py-1 text-left outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
                    >
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="text-xs text-muted-foreground">{label}</span>{" "}
                        <span className="font-medium break-words">{value}</span>
                      </span>
                      <Pencil aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
                    </button>
                  </li>
                );
              })}
            </ul>
            <div className="flex items-start gap-3 border-t pt-3 text-sm">
              <input
                id="chat-code"
                type="checkbox"
                checked={accepted}
                onChange={(e) => {
                  setAccepted(e.target.checked);
                  setError("");
                }}
                aria-invalid={error === "codeRequired" ? true : undefined}
                className="mt-0.5 size-6 shrink-0 accent-primary"
              />
              <label htmlFor="chat-code">
                {terms.rich("codeAccepted", {
                  link: code("/verified#code"),
                  terms: code("/legal/sellers"),
                })}
              </label>
            </div>
            <Button
              type="button"
              disabled={pending}
              onClick={() => void openStore()}
              className="mt-1 h-12 text-base"
            >
              {pending && <Loader2 aria-hidden className="animate-spin" />}
              {pending ? ts("opening") : ts("open")}
            </Button>
          </div>
        </Bubble>
      )}
      {error && refused && (
        <Bubble mine who={t("you")}>
          <p className="break-words">{refused}</p>
        </Bubble>
      )}
      {error && (
        <div role="alert">
          <Bubble who={t("bot")}>
            <p className="text-destructive">{say(error)}</p>
          </Bubble>
        </div>
      )}
    </ChatFrame>
  );
}

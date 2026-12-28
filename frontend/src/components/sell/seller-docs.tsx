"use client";

import { Loader2, Upload } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useId, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import type { Declaration, DocumentKind } from "@/lib/api/account";
import { isMessage } from "@/lib/api/problem";
import { sendDocument } from "@/lib/merchant/send-document";

/** A document chosen on the last screen. The file lives in memory only, like the password. */
export type PickedDoc = { id: string; file: File };

/** Business documents of the store; hallmark and lab documents belong to a product (cabinet). */
const KINDS = ["TAX_ID", "TRADE_LICENSE"] as const satisfies readonly DocumentKind[];

/**
 * Sends the chosen documents once the store exists (#535): the seller says what each file is and
 * confirms the declaration, as in the cabinet. A file that was not kept stays in the list.
 */
export function SellerDocs({
  docs,
  onSent,
}: {
  docs: PickedDoc[];
  /** Called for each document the API kept. */
  onSent: (id: string) => void;
}) {
  const t = useTranslations("Merchant.documents");
  const td = useTranslations("Sell.done.docs");
  const ta = useTranslations("Auth");
  const id = useId();
  const [declaration, setDeclaration] = useState<Declaration | "loading" | null>("loading");
  const [kinds, setKinds] = useState<Record<string, DocumentKind>>({});
  const [accepted, setAccepted] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    fetch("/api/merchant/documents/declaration")
      .then((r) => (r.ok ? (r.json() as Promise<Declaration>) : null))
      .catch(() => null)
      .then((d) => {
        if (live) setDeclaration(d);
      });
    return () => {
      live = false;
    };
  }, []);

  const text = (key: string) => {
    if (isMessage(key)) return key;
    if (t.has(`errors.${key}` as "errors.upload")) return t(`errors.${key}` as "errors.upload");
    if (ta.has(`errors.${key}` as "errors.server")) return ta(`errors.${key}` as "errors.server");
    return ta("errors.server");
  };

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (declaration === "loading" || !declaration) return;
    if (!accepted) return setError("declaration");
    setError(null);
    setPending(true);
    try {
      for (const doc of docs) {
        const kind = kinds[doc.id] ?? "TAX_ID";
        const result = await sendDocument(
          doc.file,
          { checkKind: "DOCUMENTS", kind, productId: null },
          declaration,
        );
        // A file whose answer was lost the first time is there already: go on with the next one.
        if (!result.ok && !result.alreadySent) return setError(result.error);
        onSent(doc.id);
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <section aria-labelledby={`${id}-title`} className="flex flex-col gap-3">
      <h3 id={`${id}-title`} className="text-lg">
        {td("title")}
      </h3>
      <p className="text-sm text-muted-foreground">
        {declaration === null ? td("unavailable") : td("text")}
      </p>
      {declaration === "loading" && (
        <Loader2 aria-hidden className="size-5 animate-spin text-muted-foreground" />
      )}
      {declaration !== null && declaration !== "loading" && (
        <form noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
          <ul className="flex flex-col gap-2">
            {docs.map((d) => (
              <li
                key={d.id}
                className="flex flex-col gap-2 rounded-lg border p-3 text-sm sm:flex-row sm:items-center"
              >
                <span className="min-w-0 flex-1 truncate">{d.file.name}</span>
                <select
                  aria-label={td("kindOf", { name: d.file.name })}
                  value={kinds[d.id] ?? "TAX_ID"}
                  disabled={pending}
                  onChange={(e) =>
                    setKinds((all) => ({ ...all, [d.id]: e.target.value as DocumentKind }))
                  }
                  className="h-11 rounded-md border border-input bg-background px-3 text-base"
                >
                  {KINDS.map((k) => (
                    <option key={k} value={k}>
                      {t(`kind.${k}`)}
                    </option>
                  ))}
                </select>
              </li>
            ))}
          </ul>
          <fieldset className="flex flex-col gap-3 rounded-lg border p-4">
            <legend className="px-1 text-sm font-semibold">{t("declarationTitle")}</legend>
            {declaration.draft && (
              <p className="text-xs text-muted-foreground">{t("declarationDraft")}</p>
            )}
            <div className="max-h-56 overflow-y-auto text-sm whitespace-pre-line" tabIndex={0}>
              {declaration.text}
            </div>
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                checked={accepted}
                onChange={(e) => setAccepted(e.target.checked)}
                className="mt-1 size-4"
              />
              {t("accept")}
            </label>
          </fieldset>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {text(error)}
            </p>
          )}
          <Button type="submit" variant="outline" disabled={pending} className="h-11 self-start">
            {pending ? <Loader2 aria-hidden className="animate-spin" /> : <Upload aria-hidden />}
            {pending ? t("sending") : td("send")}
          </Button>
        </form>
      )}
    </section>
  );
}

"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";

const KNOWN = ["unavailable", "sessionExpired", "rateLimited"] as const;

/** One promo code request at a time: busy state, the error as a sentence, and a page refresh. */
export function useSend() {
  const t = useTranslations("Promo.errors");
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send(
    path: string,
    method: "POST" | "PUT" | "DELETE",
    body?: unknown,
  ): Promise<boolean> {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(path, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (res.ok) {
        router.refresh();
        return true;
      }
      const answer = (await res.json().catch(() => ({}))) as { errors?: Record<string, string> };
      const { form, ...fields } = answer.errors ?? {};
      const key = KNOWN.find((k) => k === form);
      // A field's own sentence says more than the general one.
      const sentence = [...Object.values(fields), form].find((m) => m && /\s/.test(m));
      setError(key ? t(key) : (sentence ?? t("server")));
    } catch {
      setError(t("unavailable"));
    } finally {
      setBusy(false);
    }
    return false;
  }

  return { busy, error, send };
}

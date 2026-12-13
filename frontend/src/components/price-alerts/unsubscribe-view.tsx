"use client";

import { CircleAlert, CircleCheck, LoaderCircle, RotateCcw } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { tokenFromHash } from "@/lib/notice-links";

type Texts = {
  working: string;
  done: string;
  invalid: string;
  error: string;
  retry: string;
  settings: string;
  home: string;
};

type Status = "working" | "done" | "invalid" | "error";

/**
 * Turns price and store e-mails off as soon as the page opens (one click: the link itself),
 * then says so (#365). The token is taken out of the address bar at once.
 */
export function UnsubscribeView({ texts }: { texts: Texts }) {
  const [status, setStatus] = useState<Status>("working");
  // undefined until read; a ref survives the dev-mode double effect (the fragment is gone by then).
  const token = useRef<string | null | undefined>(undefined);

  const send = useCallback(async (value: string | null) => {
    if (!value) return setStatus("invalid");
    setStatus("working");
    const res = await fetch(`/api/email/unsubscribe?token=${encodeURIComponent(value)}`, {
      method: "POST",
    }).catch(() => null);
    setStatus(res?.ok ? "done" : res?.status === 400 ? "invalid" : "error");
  }, []);

  useEffect(() => {
    if (token.current === undefined) {
      token.current = tokenFromHash(window.location.hash);
      if (window.location.hash) {
        window.history.replaceState(null, "", window.location.pathname + window.location.search);
      }
    }
    void Promise.resolve(token.current).then(send);
  }, [send]);

  return (
    <div className="flex flex-col gap-4" aria-live="polite">
      {status === "working" ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <LoaderCircle aria-hidden className="size-4 animate-spin motion-reduce:animate-none" />
          {texts.working}
        </p>
      ) : status === "done" ? (
        <p className="flex gap-2 text-sm">
          <CircleCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-primary" />
          {texts.done}
        </p>
      ) : (
        <p role="alert" className="flex gap-2 text-sm">
          <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-destructive" />
          {status === "invalid" ? texts.invalid : texts.error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {status === "error" && (
          <Button type="button" variant="outline" onClick={() => void send(token.current ?? null)}>
            <RotateCcw aria-hidden />
            {texts.retry}
          </Button>
        )}
        <Link
          href="/account#price-alerts"
          prefetch={false}
          className={buttonVariants({ variant: status === "done" ? "default" : "outline" })}
        >
          {texts.settings}
        </Link>
        <Link href="/" prefetch={false} className={buttonVariants({ variant: "ghost" })}>
          {texts.home}
        </Link>
      </div>
    </div>
  );
}

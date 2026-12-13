"use client";

import { useTranslations } from "next-intl";
import { useEffect, useId, useState } from "react";
import { Switch } from "@/components/ui/switch";
import { applicationServerKey } from "@/lib/notice-links";

type State =
  | { status: "hidden" }
  | { status: "ready"; on: boolean; busy: boolean; error: "blocked" | "failed" | null };

const supported = () =>
  typeof window !== "undefined" &&
  "serviceWorker" in navigator &&
  "PushManager" in window &&
  "Notification" in window;

async function registration(): Promise<ServiceWorkerRegistration> {
  // Production pages register /sw.js after load; this page may be the first one opened.
  const existing = await navigator.serviceWorker.getRegistration("/");
  return existing ?? navigator.serviceWorker.register("/sw.js", { scope: "/" });
}

/**
 * Browser push switch on the account page (#365). Loaded only here, as its own chunk, so no
 * other page carries it. Hidden when the browser has no push or the server has no VAPID
 * keys. The browser asks for permission only when the buyer turns the switch on.
 */
export default function PushToggle() {
  const t = useTranslations("Account.priceAlerts");
  const id = useId();
  const [key, setKey] = useState<string | null>(null);
  const [state, setState] = useState<State>({ status: "hidden" });

  useEffect(() => {
    if (!supported()) return;
    const ctrl = new AbortController();
    (async () => {
      const res = await fetch("/api/push/key", { signal: ctrl.signal });
      if (!res.ok) return;
      const data = (await res.json()) as { enabled?: boolean; publicKey?: string | null };
      if (!data.enabled || !data.publicKey) return;
      setKey(data.publicKey);
      let on = false;
      const sub = await (await registration()).pushManager.getSubscription();
      if (sub && Notification.permission === "granted") {
        const check = await fetch(
          `/api/push/subscriptions?endpoint=${encodeURIComponent(sub.endpoint)}`,
          { signal: ctrl.signal },
        );
        on = check.ok && ((await check.json()) as { subscribed?: boolean }).subscribed === true;
      }
      setState({ status: "ready", on, busy: false, error: null });
    })().catch(() => undefined);
    return () => ctrl.abort();
  }, []);

  if (state.status === "hidden" || !key) return null;

  async function turnOn(publicKey: string) {
    const permission = await Notification.requestPermission();
    if (permission !== "granted") return "blocked" as const;
    const reg = await registration();
    const sub =
      (await reg.pushManager.getSubscription()) ??
      (await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: applicationServerKey(publicKey),
      }));
    const res = await fetch("/api/push/subscriptions", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(sub.toJSON()),
    });
    return res.ok ? null : ("failed" as const);
  }

  async function turnOff() {
    const sub = await (await registration()).pushManager.getSubscription();
    if (!sub) return null;
    const res = await fetch(
      `/api/push/subscriptions?endpoint=${encodeURIComponent(sub.endpoint)}`,
      { method: "DELETE" },
    );
    await sub.unsubscribe().catch(() => false);
    return res.ok ? null : ("failed" as const);
  }

  async function toggle(on: boolean) {
    if (state.status !== "ready" || !key) return;
    setState({ ...state, busy: true, error: null });
    const error = await (on ? turnOn(key) : turnOff()).catch(() => "failed" as const);
    setState({ status: "ready", on: error ? !on : on, busy: false, error });
  }

  return (
    <div className="flex flex-col gap-2 rounded-lg border p-4">
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <label id={`${id}-label`} htmlFor={id} className="text-sm font-medium">
            {t("push")}
          </label>
          <p id={`${id}-hint`} className="text-xs text-muted-foreground">
            {t("pushHint")}
          </p>
        </div>
        <Switch
          id={id}
          aria-labelledby={`${id}-label`}
          aria-describedby={`${id}-hint`}
          checked={state.on}
          disabled={state.busy}
          onCheckedChange={(on) => void toggle(on)}
        />
      </div>
      {state.error && (
        <p role="alert" className="text-sm text-destructive">
          {t(state.error === "blocked" ? "pushBlocked" : "pushError")}
        </p>
      )}
    </div>
  );
}

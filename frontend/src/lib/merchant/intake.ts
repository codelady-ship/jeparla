import type { MerchantStore } from "@/types/merchant";

/**
 * Catalog intake (V79): uploads wait for the Jeparla team, who prepare them within
 * INTAKE_HOURS, a build value (JEPARLA_INTAKE_HOURS of the deploy, which the API reads too).
 * Times come from the API; these only turn them into something to show. No client clock: the
 * server renders them, so nothing differs between the server and the browser.
 */
export const INTAKE_HOURS = Number(process.env.NEXT_PUBLIC_INTAKE_HOURS) || 24;

/**
 * Whether sellers are promised a catalog within 24 hours. On unless NEXT_PUBLIC_INTAKE_PROMISE is
 * "false" (a build value). Off: the seller's texts name no time and nothing is called late. The admin
 * queue keeps its 24 hour goal either way.
 */
export const intakePromised = (value = process.env.NEXT_PUBLIC_INTAKE_PROMISE) =>
  value?.trim().toLowerCase() !== "false";

const HOUR = 3_600_000;

/** When an upload that waits since `iso` must be ready. */
export const readyBy = (iso: string) =>
  new Date(new Date(iso).getTime() + INTAKE_HOURS * HOUR).toISOString();

/** "15.12.2026, 14:30" in Baku (UTC+4 all year), the same in every language. */
export function bakuDateTime(iso: string): string {
  const [date, time] = new Date(new Date(iso).getTime() + 4 * HOUR).toISOString().split("T");
  return `${date.split("-").reverse().join(".")}, ${time.slice(0, 5)}`;
}

/** Hours until `deadline` (started hours count), or full hours since it passed. */
export function timeLeft(deadline: string, now: Date): { overdue: boolean; hours: number } {
  const ms = new Date(deadline).getTime() - now.getTime();
  return ms < 0
    ? { overdue: true, hours: Math.floor(-ms / HOUR) }
    : { overdue: false, hours: Math.ceil(ms / HOUR) };
}

/**
 * The store is still being checked: its products may be sent already and go to review by themselves
 * once the store is approved and the seller verified. The backend decides; this only picks texts.
 */
export const isStoreChecking = (store: Pick<MerchantStore, "sellerStatus" | "status">) =>
  store.sellerStatus !== "REJECTED" &&
  store.status !== "REJECTED" &&
  store.status !== "BLOCKED" &&
  (store.sellerStatus !== "VERIFIED" || store.status === "PENDING");

export type DoneKey = "DRAFT" | "REQUESTED" | "IN_REVIEW" | "APPROVED" | "KEPT";

/** Which text the form shows after saving: what really happened to the product. */
export function doneKey(status: string, reviewRequested: boolean): DoneKey {
  if (status === "DRAFT") return reviewRequested ? "REQUESTED" : "DRAFT";
  return status === "IN_REVIEW" || status === "APPROVED" ? status : "KEPT";
}

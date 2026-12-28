/** Days of the chat are days in Baku (UTC+4 all year). */
const BAKU = 4 * 3_600_000;

/** "2026-12-28" */
export const bakuDay = (iso: string) =>
  new Date(new Date(iso).getTime() + BAKU).toISOString().slice(0, 10);

/** The first moment of the day `iso` falls on. */
export const bakuDayStart = (iso: string) =>
  new Date(new Date(`${bakuDay(iso)}T00:00:00Z`).getTime() - BAKU).toISOString();

/** "28.12.2026", the same in every language and on the server. */
export const dayLabel = (iso: string) => bakuDay(iso).split("-").reverse().join(".");

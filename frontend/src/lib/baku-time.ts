import { bakuDateTime } from "@/lib/merchant/intake";

/**
 * "24.12.2026 00:30" in Baku, for lists of events (notifications, audit log, suspensions). The API
 * sends UTC instants, so the text must never be cut out of the ISO string (#526).
 */
export const bakuStamp = (iso: string) => bakuDateTime(iso).replace(",", "");

import { takeHashToken } from "@/lib/auth/recovery";
import { SAMPLE_LINK_KEY as KEY } from "@/lib/merchant/chat/forget";
import { readSignup, type SignupAnswers, type SignupStep } from "@/lib/seller/chat";
import type { SampleInvite } from "@/types/sample";

/**
 * The take-over link of a sample page (#646) in the store's browser. Its token leaves the address bar at once and stays
 * in this tab until the store is opened or the seller signs out.
 */
export function takeInviteToken(): { token: string; fresh: boolean } | null {
  const fresh = takeHashToken();
  try {
    if (fresh) sessionStorage.setItem(KEY, fresh);
    const token = fresh ?? sessionStorage.getItem(KEY);
    return token ? { token, fresh: fresh !== null } : null;
  } catch {
    return fresh ? { token: fresh, fresh: true } : null;
  }
}

export function dropInviteToken() {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // Private mode: nothing was kept.
  }
}

/** What the page already says about the store, as answers; a value the chat would refuse is asked instead. */
export function inviteAnswers(invite: SampleInvite): SignupAnswers {
  const out: SignupAnswers = {};
  const values: [SignupStep, string | null][] = [
    ["kind", invite.sellerKind],
    ["storeName", invite.name],
    ["address", invite.address],
    ["city", invite.city],
  ];
  for (const [step, value] of values) {
    const read = value ? readSignup(step, value, out) : null;
    if (read && "answers" in read) Object.assign(out, read.answers);
  }
  return out;
}

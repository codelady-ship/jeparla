"use client";

import { UserRound } from "lucide-react";
import { useEffect, useState } from "react";
import { buttonVariants } from "@/components/ui/button";
import { Link, useRouter } from "@/i18n/navigation";
import { useSession } from "@/lib/auth/client";
import { useChunk } from "@/lib/use-chunk";

export type AccountLabels = {
  login: string;
  account: string;
  dashboard: string;
  favorites: string;
  myAccount: string;
  logout: string;
};

const load = () => import("./signed-in-menu");

/**
 * Guest: link to /login. Signed in: menu with the role's home and sign-out. Until the menu's code is
 * there, a press asks for it again and opens it, or goes to the account page (#556).
 */
export function AccountMenu({ labels }: { labels: AccountLabels }) {
  const state = useSession();
  const icon = buttonVariants({ variant: "ghost", size: "icon" });
  const session = state.status === "ready" ? state.session : null;
  const { chunk, request } = useChunk(load);
  const signedIn = session !== null;
  useEffect(() => {
    if (signedIn) void request();
  }, [signedIn, request]);
  const router = useRouter();
  const [pressed, setPressed] = useState(false);
  if (!session)
    return (
      <Link href="/login" prefetch={false} className={icon} aria-label={labels.login}>
        <UserRound aria-hidden />
      </Link>
    );
  if (!chunk)
    return (
      <Link
        href="/account"
        prefetch={false}
        className={icon}
        aria-label={labels.account}
        onClick={async (e) => {
          // A new tab is the browser's business.
          if (e.metaKey || e.ctrlKey || e.shiftKey) return;
          e.preventDefault();
          setPressed(true);
          if (await request()) return;
          setPressed(false);
          router.push("/account");
        }}
      >
        <UserRound aria-hidden />
      </Link>
    );
  const SignedInMenu = chunk.default;
  return <SignedInMenu session={session} labels={labels} defaultOpen={pressed} />;
}

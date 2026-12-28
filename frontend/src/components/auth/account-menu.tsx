"use client";

import { UserRound } from "lucide-react";
import { useEffect } from "react";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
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

/** Guest: link to /login. Signed in: menu with the role's home and sign-out. */
export function AccountMenu({ labels }: { labels: AccountLabels }) {
  const state = useSession();
  const icon = buttonVariants({ variant: "ghost", size: "icon" });
  const session = state.status === "ready" ? state.session : null;
  const { chunk, request } = useChunk(load);
  const signedIn = session !== null;
  useEffect(() => {
    if (signedIn) void request();
  }, [signedIn, request]);
  const login = (
    <Link href="/login" prefetch={false} className={icon} aria-label={labels.login}>
      <UserRound aria-hidden />
    </Link>
  );
  if (!session || !chunk) return login;
  const SignedInMenu = chunk.default;
  return <SignedInMenu session={session} labels={labels} />;
}

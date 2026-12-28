"use client";

import { Gem } from "lucide-react";
import { useLocale } from "next-intl";
import type { ReactNode } from "react";
import { Bubble } from "@/components/chat/frame";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import type { TeamMessage } from "@/types/team-chat";

/** One message as plain text: React escapes it, nothing somebody wrote becomes markup or a link. */
export function TeamBubble({
  message: m,
  mine,
  who,
  state,
}: {
  message: Pick<TeamMessage, "text" | "at" | "product">;
  mine: boolean;
  who: string;
  state?: ReactNode;
}) {
  const locale = useLocale() as Locale;
  return (
    <Bubble mine={mine} who={who} at={m.at} state={state}>
      {m.product && (
        <Link
          href={`/products/${m.product.slug}`}
          prefetch={false}
          className="flex min-h-11 items-center gap-2 text-sm font-medium underline underline-offset-4"
        >
          <Gem aria-hidden className="size-4 shrink-0" />
          <span className="min-w-0 break-words">{m.product.name[locale]}</span>
        </Link>
      )}
      <p className="break-words whitespace-pre-wrap">{m.text}</p>
    </Bubble>
  );
}

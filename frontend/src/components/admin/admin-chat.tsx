"use client";

import { useTranslations } from "next-intl";
import { KeptMessages } from "@/components/chat/history";
import type { KeptMessage } from "@/lib/merchant/chat/log";
import type { ChatOptions } from "@/lib/merchant/chat/understand";

/** One page of a seller's chat, to read only (#632). `photos` are private links that work for 15 minutes. */
export function AdminChat({
  messages,
  options,
  photos,
  seller,
}: {
  messages: KeptMessage[];
  options: ChatOptions;
  photos: Record<string, string>;
  seller: string;
}) {
  const t = useTranslations("Chat");
  return (
    <div
      role="group"
      aria-label={t("log")}
      className="flex max-w-3xl flex-col gap-2 rounded-lg border bg-muted/60 px-3 py-4 sm:px-4"
    >
      <KeptMessages
        messages={messages}
        options={options}
        urlOf={(key) => photos[key]}
        mine={seller}
      />
    </div>
  );
}

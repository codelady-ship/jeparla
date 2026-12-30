"use client";

import { MessageCircle } from "lucide-react";
import { useLocale } from "next-intl";
import { useState } from "react";
import { buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { sendContactClick } from "@/lib/contact-click";
import { guidedLink } from "@/lib/guided-message";
import { referralSourceFor } from "@/lib/referral";
import type { GuidedMessage } from "@/types/contact-prompts";
import { cn } from "cn";

/** The buyer only chooses; the answers become a ready WhatsApp message to the store (#361). */
export function GuidedContact({
  productId,
  storeSlug,
  href,
  data,
  open,
  onOpenChange,
}: {
  productId: number;
  storeSlug: string;
  /** The plain WhatsApp link of the chosen size: the message starts with its text. */
  href: string;
  data: GuidedMessage;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const locale = useLocale();
  const [chosen, setChosen] = useState<Record<number, number>>({});
  const { labels, prompts } = data;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent closeLabel={labels.close} className="max-h-[85dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{labels.title}</DialogTitle>
          <DialogDescription>{labels.text}</DialogDescription>
        </DialogHeader>
        {prompts.map((p) => (
          <fieldset key={p.id} className="flex flex-col gap-2">
            <legend className="mb-2 text-sm font-semibold">{p.title}</legend>
            <div className="flex flex-wrap gap-2">
              {p.options.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  aria-pressed={chosen[p.id] === o.id}
                  onClick={() =>
                    setChosen(({ [p.id]: before, ...others }) =>
                      before === o.id ? others : { ...others, [p.id]: o.id },
                    )
                  }
                  className={cn(
                    "inline-flex min-h-9 min-w-11 items-center justify-center rounded-full border px-3 text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 pointer-coarse:min-h-11",
                    chosen[p.id] === o.id && "border-primary bg-primary text-primary-foreground",
                  )}
                >
                  {o.label}
                </button>
              ))}
            </div>
            {p.sizeGuide && (
              <a
                href={`/${locale}/size-guide`}
                target="_blank"
                rel="noopener"
                className="self-start py-1 text-sm underline underline-offset-4 pointer-coarse:py-3"
              >
                {labels.sizeGuide}
              </a>
            )}
          </fieldset>
        ))}
        <DialogFooter>
          <a
            href={guidedLink(href, prompts, chosen)}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() =>
              sendContactClick({
                productId,
                question: "GENERAL",
                ref: referralSourceFor(storeSlug),
                answers: Object.values(chosen),
              })
            }
            className={cn(buttonVariants({ variant: "gold", size: "lg" }), "h-12 w-full text-base")}
          >
            <MessageCircle aria-hidden />
            {labels.send}
          </a>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

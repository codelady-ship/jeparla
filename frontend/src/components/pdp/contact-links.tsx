"use client";

import { MessageCircle } from "lucide-react";
import { useState } from "react";
import { buttonVariants } from "@/components/ui/button";
import type { ContactQuestion } from "@/lib/whatsapp";
import { cn } from "cn";

export type ContactLink = { question: ContactQuestion; label: string; href: string };

/** The ready questions of a product page (#111) and the WhatsApp button that sends the chosen one. */
export function ContactLinks({
  links,
  legend,
  label,
  onOpen,
}: {
  /** The first one is chosen at the start. */
  links: ContactLink[];
  legend: string;
  label: string;
  onOpen?: (question: ContactQuestion) => void;
}) {
  const [question, setQuestion] = useState(links[0]?.question);
  const contact = links.find((w) => w.question === question) ?? links[0];
  return (
    <>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-semibold">{legend}</legend>
        <div className="flex flex-wrap gap-2">
          {links.map((w) => (
            <label
              key={w.question}
              className={cn(
                "inline-flex min-h-8 cursor-pointer items-center rounded-full border px-3 text-sm has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/50 pointer-coarse:min-h-11",
                w.question === contact?.question &&
                  "border-primary bg-primary text-primary-foreground",
              )}
            >
              <input
                type="radio"
                name="contact-question"
                value={w.question}
                checked={w.question === contact?.question}
                onChange={() => setQuestion(w.question)}
                className="sr-only"
              />
              {w.label}
            </label>
          ))}
        </div>
      </fieldset>

      <a
        href={contact?.href ?? "#"}
        target="_blank"
        rel="noopener noreferrer"
        data-keep-clear=""
        onClick={() => {
          if (contact) onOpen?.(contact.question);
        }}
        className={cn(buttonVariants({ variant: "gold", size: "lg" }), "h-12 w-full text-base")}
      >
        <MessageCircle aria-hidden />
        {label}
      </a>
    </>
  );
}

"use client";

import { ListChecks } from "lucide-react";
import { useLocale } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { preload, useChunk } from "@/lib/use-chunk";
import type { GuidedMessage } from "@/types/contact-prompts";

const load = () => import("./guided-contact");

type Props = { productId: number; storeSlug: string; label: string; href: string };

/** Opens the guided WhatsApp message (#361); its window, texts and questions load only then. */
export function GuidedContactButton({ label, ...rest }: Props) {
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [data, setData] = useState<GuidedMessage | null>(null);
  const { chunk, request } = useChunk(load);
  const Window = chunk?.GuidedContact;

  async function press() {
    setBusy(true);
    const questions = data
      ? data
      : fetch(`/api/contact-prompts?product=${rest.productId}&locale=${locale}`)
          .then((res) => (res.ok ? (res.json() as Promise<GuidedMessage>) : null))
          .catch(() => null);
    const [ready, body] = await Promise.all([request(), questions]);
    setBusy(false);
    // Without the questions the buyer still gets to the store, with the plain message.
    if (!ready || !body?.prompts.length) return window.location.assign(rest.href);
    setData(body);
    setOpen(true);
  }

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="lg"
        className="h-11 w-full"
        aria-haspopup="dialog"
        aria-busy={busy || undefined}
        onPointerDown={() => preload(load)}
        onClick={() => !busy && void press()}
      >
        <ListChecks aria-hidden />
        {label}
      </Button>
      {Window && data && <Window {...rest} data={data} open={open} onOpenChange={setOpen} />}
    </>
  );
}

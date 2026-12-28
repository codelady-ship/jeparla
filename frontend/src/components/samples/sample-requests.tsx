"use client";

import { Check, Store, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { preload, useChunk } from "@/lib/use-chunk";
import type { SampleRequestKind } from "@/types/sample";

const load = () => import("./sample-request-dialog");

/**
 * "This is my store" and "remove this page" (#646). The form is its own chunk: every store page is this route, and the
 * page of a store that has joined does not ship it (script budget).
 */
export function SampleRequests({ slug }: { slug: string }) {
  const t = useTranslations("Samples.request");
  const [kind, setKind] = useState<SampleRequestKind | null>(null);
  const [sent, setSent] = useState<SampleRequestKind | null>(null);
  const { chunk, request } = useChunk(load);
  const Dialog = chunk?.SampleRequestDialog;

  const open = async (next: SampleRequestKind) => {
    setKind(next);
    if (!(await request())) setKind(null);
  };
  const early = {
    onPointerEnter: () => preload(load),
    onPointerDown: () => preload(load),
    onFocus: () => preload(load),
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          className="h-11 px-4"
          aria-haspopup="dialog"
          {...early}
          onClick={() => void open("OWNER")}
        >
          <Store aria-hidden />
          {t("OWNER.button")}
        </Button>
        <Button
          type="button"
          variant="ghost"
          className="h-11 px-4"
          aria-haspopup="dialog"
          {...early}
          onClick={() => void open("REMOVE")}
        >
          <Trash2 aria-hidden />
          {t("REMOVE.button")}
        </Button>
      </div>
      <p role="status" className="text-sm">
        {sent && (
          <span className="flex items-start gap-2">
            <Check aria-hidden className="mt-0.5 size-4 shrink-0 text-gold-text" />
            {t(`${sent}.sent`)}
          </span>
        )}
      </p>
      {kind && Dialog && (
        <Dialog
          slug={slug}
          kind={kind}
          onClose={() => setKind(null)}
          onSent={() => {
            setSent(kind);
            setKind(null);
          }}
        />
      )}
    </div>
  );
}

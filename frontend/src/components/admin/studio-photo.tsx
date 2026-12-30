"use client";

import { ImagePlus, Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRef, useState, type ChangeEvent } from "react";
import { Button } from "@/components/ui/button";
import { useRouter } from "@/i18n/navigation";
import { sendStudioPhoto } from "@/lib/samples/upload";

/** The team's studio photo of a waiting product (#646), put before the seller's own; the review stays as it is. */
export function StudioPhoto({ productId, name }: { productId: number; name: string }) {
  const t = useTranslations("Admin.intake.studio");
  const router = useRouter();
  const file = useRef<HTMLInputElement>(null);
  const [ai, setAi] = useState(true);
  const [state, setState] = useState<"idle" | "busy" | "done" | "failed">("idle");

  async function pick(e: ChangeEvent<HTMLInputElement>) {
    const chosen = e.target.files?.[0];
    e.target.value = "";
    if (!chosen) return;
    setState("busy");
    const ok = await sendStudioPhoto(productId, chosen, ai);
    setState(ok ? "done" : "failed");
    if (ok) router.refresh();
  }

  return (
    <div className="mt-4 flex flex-col items-start gap-2 border-t pt-4 text-sm">
      <label className="flex min-h-11 items-center gap-3">
        <input
          type="checkbox"
          checked={ai}
          onChange={(e) => setAi(e.target.checked)}
          className="size-5 shrink-0 accent-primary"
        />
        {t("ai")}
      </label>
      <input
        ref={file}
        type="file"
        hidden
        accept="image/jpeg,image/png,image/webp"
        onChange={(e) => void pick(e)}
      />
      <Button
        type="button"
        variant="outline"
        size="lg"
        disabled={state === "busy"}
        aria-label={t("named", { name })}
        onClick={() => file.current?.click()}
      >
        {state === "busy" ? (
          <Loader2 aria-hidden className="animate-spin" />
        ) : (
          <ImagePlus aria-hidden />
        )}
        {t("add")}
      </Button>
      <p className="text-muted-foreground">{t("hint")}</p>
      <p role="status" className="empty:hidden">
        {state === "done" && t("done")}
      </p>
      {state === "failed" && (
        <p role="alert" className="text-destructive">
          {t("failed")}
        </p>
      )}
    </div>
  );
}

import { Info } from "lucide-react";
import { useTranslations } from "next-intl";

/** Says plainly who made the page and that the store has not joined (#646). */
export function SampleNotice() {
  const t = useTranslations("Samples");
  return (
    <p className="flex max-w-3xl items-start gap-2 rounded-lg border bg-muted/40 p-3 text-sm leading-relaxed">
      <Info aria-hidden className="mt-0.5 size-4 shrink-0 text-gold-text" />
      <span>{t("notice")}</span>
    </p>
  );
}

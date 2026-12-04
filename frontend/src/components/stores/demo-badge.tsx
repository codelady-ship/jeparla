import { Info } from "lucide-react";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";

/**
 * "Nümunə mağaza (demo)" (#320): an invented store of the demo showcase is never shown as a
 * real one. Outline, not gold: it is a warning, not a quality mark.
 */
export function DemoBadge({ className }: { className?: string }) {
  const t = useTranslations("DemoStore");
  return (
    <Badge variant="outline" className={className}>
      <Info aria-hidden />
      {t("badge")}
    </Badge>
  );
}

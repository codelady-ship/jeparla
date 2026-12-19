import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { bakuDateTime, timeLeft } from "@/lib/merchant/intake";

/** Time left or overdue against the 24 hours, in words and not by colour alone. */
export function IntakeTime({ readyBy, now }: { readyBy: string; now: Date }) {
  const t = useTranslations("Admin.intake");
  const { overdue, hours } = timeLeft(readyBy, now);
  return (
    <span className="flex flex-wrap items-center gap-2">
      <Badge variant={overdue ? "destructive" : "gold"}>
        {t(overdue ? "late" : "left", { hours })}
      </Badge>
      <span className="text-sm text-muted-foreground">
        {t("readyBy", { at: bakuDateTime(readyBy) })}
      </span>
    </span>
  );
}

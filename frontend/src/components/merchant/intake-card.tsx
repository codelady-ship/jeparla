import { Clock, MessageCircle } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { buttonVariants } from "@/components/ui/button";
import { bakuDateTime, INTAKE_HOURS, intakePromised } from "@/lib/merchant/intake";
import { whatsappLink } from "@/lib/whatsapp";
import type { MerchantIntake } from "@/types/merchant";

/**
 * What the seller sees after an upload (V79): it reached the Jeparla team, when, and by when the
 * catalog is ready (no time when the 24 hour promise is off). Nothing waits: no card. After 30 photos it says how to ask for more speed.
 */
export async function IntakeCard({ intake }: { intake: MerchantIntake | null }) {
  if (!intake?.waitingSince || !intake.readyBy) return null;
  const t = await getTranslations("Merchant.intake");
  const { speedUp } = intake;
  const times = {
    since: bakuDateTime(intake.waitingSince),
    until: bakuDateTime(intake.readyBy),
    hours: INTAKE_HOURS,
  };
  const [title, text] = !intakePromised()
    ? [t("titleNoTime"), t("textNoTime")]
    : intake.overdue
      ? [t("overdueTitle"), t("overdueText", times)]
      : [t("title", times), t("readyBy", times)];
  return (
    <section
      aria-labelledby="intake"
      className="flex flex-col gap-4 rounded-lg border border-gold/50 bg-card p-5"
    >
      <div className="flex gap-3">
        <Clock aria-hidden className="mt-1 size-5 shrink-0 text-gold-text" />
        <div className="flex flex-col gap-1 text-sm">
          <h2 id="intake" className="text-xl">
            {title}
          </h2>
          <p>{t("received", { photos: intake.photos, since: times.since })}</p>
          <p>{text}</p>
          <p className="text-muted-foreground">{t("private")}</p>
        </div>
      </div>
      {speedUp && (
        <div className="flex flex-col gap-3 border-t pt-4 text-sm sm:flex-row sm:items-center sm:justify-between">
          <p>{t("speedUp", { phone: speedUp.display, text: speedUp.text })}</p>
          <a
            href={whatsappLink(speedUp.phone, speedUp.text)}
            target="_blank"
            rel="noopener noreferrer"
            className={buttonVariants({
              variant: "outline",
              size: "lg",
              className: "shrink-0 self-start sm:self-auto",
            })}
          >
            <MessageCircle aria-hidden />
            {t("write")}
          </a>
        </div>
      )}
    </section>
  );
}

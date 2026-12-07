import { Camera, Clapperboard, Hand, Music, Sun, Type, ZoomIn, Zap } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  POST_VIDEO_HEIGHT,
  POST_VIDEO_MAX_BYTES,
  POST_VIDEO_MAX_SECONDS,
  POST_VIDEO_MIN_SECONDS,
  POST_VIDEO_WIDTH,
} from "@/lib/merchant/posts";

const TIPS = [
  { key: "light", Icon: Sun },
  { key: "steady", Icon: Hand },
  { key: "closeUp", Icon: ZoomIn },
  { key: "hook", Icon: Zap },
  { key: "noText", Icon: Type },
  { key: "noMusic", Icon: Music },
] as const;

/**
 * The professional video guideline (#349): a sample spec and six shooting rules, next to the
 * upload. The spec's hard limits are the ones the API enforces; the frame size is advice.
 */
export function PostGuide() {
  const t = useTranslations("Merchant.posts.guide");
  const maxMb = POST_VIDEO_MAX_BYTES / 1024 / 1024;
  const spec = [
    { label: t("format"), value: t("formatValue") },
    { label: t("resolution"), value: t("resolutionValue") },
    {
      label: t("length"),
      value: t("lengthValue", { min: POST_VIDEO_MIN_SECONDS, max: POST_VIDEO_MAX_SECONDS }),
    },
    { label: t("file"), value: t("fileValue", { max: maxMb }) },
  ];
  return (
    <section
      aria-labelledby="post-guide-title"
      className="flex flex-col gap-4 rounded-lg border bg-card p-4 sm:p-6"
    >
      <div className="flex flex-col gap-1">
        <h2 id="post-guide-title" className="flex items-center gap-2 text-xl">
          <Clapperboard aria-hidden className="size-5 text-gold-text" />
          {t("title")}
        </h2>
        <p className="text-sm text-muted-foreground">{t("intro")}</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-[auto_1fr] sm:items-start">
        {/* A drawn 9:16 frame: the sample shape, without a stock clip. */}
        <div
          aria-hidden
          className="mx-auto flex aspect-[9/16] w-24 flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed border-gold-text/60 text-center text-xs text-muted-foreground"
        >
          <Camera className="size-5 text-gold-text" />
          <span className="tabular-nums">9:16</span>
          <span className="tabular-nums">{`${POST_VIDEO_WIDTH}x${POST_VIDEO_HEIGHT}`}</span>
        </div>
        <div className="flex flex-col gap-4">
          <p className="text-sm font-medium">{t("specTitle")}</p>
          <dl className="-mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
            {spec.map(({ label, value }) => (
              <div key={label} className="contents">
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="font-medium">{value}</dd>
              </div>
            ))}
          </dl>
          <div className="flex flex-col gap-2">
            <p className="text-sm font-medium">{t("tipsTitle")}</p>
            <ul className="grid gap-2 text-sm sm:grid-cols-2">
              {TIPS.map(({ key, Icon }) => (
                <li key={key} className="flex items-start gap-2">
                  <Icon aria-hidden className="mt-0.5 size-4 shrink-0 text-gold-text" />
                  <span>{t(key)}</span>
                </li>
              ))}
            </ul>
          </div>
          <p className="text-xs text-muted-foreground">
            {t("hardLimits", {
              min: POST_VIDEO_MIN_SECONDS,
              max: POST_VIDEO_MAX_SECONDS,
              max_mb: maxMb,
            })}
          </p>
        </div>
      </div>
    </section>
  );
}

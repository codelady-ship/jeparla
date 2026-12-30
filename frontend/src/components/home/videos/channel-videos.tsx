import { ArrowUpRight } from "lucide-react";
import { getLocale, getMessages, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { IntlProvider } from "@/components/i18n/intl-provider";
import type { Locale } from "@/i18n/routing";
import { CHANNEL_URL, listChannelVideos } from "@/lib/youtube/feed";
import { GHOST_PILL_DARK } from "../pills";
import { VideoCarousel } from "./video-carousel";

/**
 * The videos of Jeparla's YouTube channel (#563), beside the budgets on the deep green band. They come
 * from the channel's public feed, so a new upload appears by itself.
 *
 * @param fallback shown when the channel has no video or YouTube does not answer
 */
export async function ChannelVideos({ fallback }: { fallback: ReactNode }) {
  const videos = await listChannelVideos();
  if (videos.length === 0) return fallback;
  const [t, messages, locale] = await Promise.all([
    getTranslations("HomeVideos"),
    getMessages(),
    getLocale(),
  ]);
  return (
    // The band is deep green in both themes, so the controls take the colours of the dark one.
    <div className="dark flex flex-col items-center gap-5 text-scene-ivory">
      <IntlProvider locale={locale as Locale} messages={{ HomeVideos: messages.HomeVideos }}>
        <VideoCarousel videos={videos} />
      </IntlProvider>
      <a href={CHANNEL_URL} target="_blank" rel="noopener" className={GHOST_PILL_DARK}>
        {t("channel")}
        <ArrowUpRight aria-hidden className="size-4" />
      </a>
      <p className="max-w-sm text-center text-xs text-scene-ivory-muted">{t("privacy")}</p>
    </div>
  );
}

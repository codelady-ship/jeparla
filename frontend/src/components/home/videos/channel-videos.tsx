import { ArrowUpRight } from "lucide-react";
import { getLocale, getMessages, getTranslations } from "next-intl/server";
import { IntlProvider } from "@/components/i18n/intl-provider";
import { Reveal } from "@/components/motion/reveal";
import type { Locale } from "@/i18n/routing";
import { CHANNEL_URL, listChannelVideos } from "@/lib/youtube/feed";
import { GHOST_PILL } from "../pills";
import { VideoCarousel } from "./video-carousel";

/**
 * The videos of Jeparla's YouTube channel at the end of the home page (#563). They come from the
 * channel's public feed, so a new upload appears by itself. No video, no section. Its own ground
 * covers the seller film, which stays pinned behind the end of the page (#292).
 */
export async function ChannelVideos() {
  const videos = await listChannelVideos();
  if (videos.length === 0) return null;
  const [t, messages, locale] = await Promise.all([
    getTranslations("HomeVideos"),
    getMessages(),
    getLocale(),
  ]);
  return (
    <section aria-labelledby="home-videos" className="relative border-t bg-background">
      <div className="home-wrap home-pad">
        <Reveal className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <h2 id="home-videos" className="home-head text-3xl sm:text-5xl">
            {t("title")}
          </h2>
          <a href={CHANNEL_URL} target="_blank" rel="noopener" className={GHOST_PILL}>
            {t("channel")}
            <ArrowUpRight aria-hidden className="size-4" />
          </a>
        </Reveal>
        <IntlProvider locale={locale as Locale} messages={{ HomeVideos: messages.HomeVideos }}>
          <VideoCarousel videos={videos} />
        </IntlProvider>
        <p className="mt-6 text-center text-xs text-muted-foreground">{t("privacy")}</p>
      </div>
    </section>
  );
}

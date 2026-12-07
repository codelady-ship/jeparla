"use client";

import { ArrowDown, ArrowUp, ImagePlus, Loader2, Send, X } from "lucide-react";
import Image from "next/image";
import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { isMessage } from "@/lib/api/problem";
import { move } from "@/lib/merchant/images";
import {
  captionTooLong,
  isPostVideoType,
  normalizeCaption,
  POST_CAPTION_MAX,
  POST_MAX_PHOTOS,
  POST_PHOTO_MAX_BYTES,
  POST_PHOTO_TYPES,
  POST_VIDEO_MAX_BYTES,
  POST_VIDEO_MAX_SECONDS,
  POST_VIDEO_MIN_SECONDS,
  POST_VIDEO_TYPES,
  postFileProblem,
  postSelectionProblem,
  type PostFileProblem,
  type PostSelectionProblem,
} from "@/lib/merchant/posts";
import {
  capturePoster,
  publishPost,
  uploadPostFile,
  videoDuration,
} from "@/lib/merchant/post-upload";
import type { StorePost } from "@/types/api";

type Picked = { id: number; file: File; url: string; progress: number | null };

const MB = 1024 * 1024;
const ACCEPT = [...POST_PHOTO_TYPES, ...POST_VIDEO_TYPES].join(",");

/**
 * The new post form (#349): 1 to 10 photos or one video, an optional caption and the AI mark.
 * Every file is checked in the browser first (type, size, video length, photo count, no mix)
 * so a wrong file costs no upload; then each goes straight to private storage through a
 * presigned URL, with its progress shown, and the API checks the stored files on publish. A
 * video also sends a poster frame drawn from the clip, when the browser can decode it.
 */
export function PostComposer({
  onPublished,
  durationOf = videoDuration,
}: {
  onPublished: (post: StorePost) => void;
  /** Reads a video's length; replaced in tests (jsdom cannot decode media). */
  durationOf?: (file: File) => Promise<number | null>;
}) {
  const t = useTranslations("Merchant.posts");
  const tm = useTranslations("Merchant");
  const id = useId();
  const [picked, setPicked] = useState<Picked[]>([]);
  const [caption, setCaption] = useState("");
  const [ai, setAi] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problems, setProblems] = useState<string[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const nextId = useRef(1);
  const urls = useRef(new Set<string>());

  // Object URLs of the previews are released when the form goes away.
  useEffect(() => {
    const held = urls.current;
    return () => held.forEach((u) => URL.revokeObjectURL(u));
  }, []);

  const limits = {
    photoMax: POST_PHOTO_MAX_BYTES / MB,
    videoMax: POST_VIDEO_MAX_BYTES / MB,
    min: POST_VIDEO_MIN_SECONDS,
    max: POST_VIDEO_MAX_SECONDS,
  };

  const fileText = (why: PostFileProblem, name: string) => {
    switch (why) {
      case "badType":
        return t("errors.badType", { name });
      case "photoTooBig":
        return t("errors.photoTooBig", { name, max: limits.photoMax });
      case "videoTooBig":
        return t("errors.videoTooBig", { name, max: limits.videoMax });
      case "videoTooShort":
        return t("errors.videoTooShort", { name, min: limits.min });
      case "videoTooLong":
        return t("errors.videoTooLong", { name, max: limits.max });
    }
  };
  const selectionText = (why: PostSelectionProblem) =>
    why === "tooManyPhotos"
      ? t("errors.tooManyPhotos", { max: POST_MAX_PHOTOS })
      : t(`errors.${why}`);
  const serverText = (key: string) => {
    if (isMessage(key)) return key;
    if (t.has(`errors.${key}` as "errors.upload")) return t(`errors.${key}` as "errors.upload");
    if (tm.has(`errors.${key}` as "errors.server")) return tm(`errors.${key}` as "errors.server");
    return tm("errors.server");
  };

  function release(item: Picked) {
    URL.revokeObjectURL(item.url);
    urls.current.delete(item.url);
  }

  async function onPick(e: ChangeEvent<HTMLInputElement>) {
    const input = e.currentTarget;
    const files = [...(input.files ?? [])];
    input.value = "";
    if (files.length === 0) return;
    setNotice(null);
    const found: string[] = [];
    const ok: File[] = [];
    for (const file of files) {
      const seconds = isPostVideoType(file.type) ? await durationOf(file) : null;
      const why = postFileProblem(file, seconds);
      if (why) found.push(fileText(why, file.name));
      else ok.push(file);
    }
    const all = [...picked.map((p) => p.file), ...ok];
    const mix = ok.length ? postSelectionProblem(all) : null;
    if (mix) {
      found.push(selectionText(mix));
    } else if (ok.length) {
      const added = ok.map((file) => {
        const url = URL.createObjectURL(file);
        urls.current.add(url);
        return { id: nextId.current++, file, url, progress: null };
      });
      setPicked((list) => [...list, ...added]);
    }
    setProblems(found);
  }

  function remove(item: Picked) {
    release(item);
    setPicked((list) => list.filter((p) => p.id !== item.id));
  }

  const setProgress = (itemId: number, progress: number) =>
    setPicked((list) => list.map((p) => (p.id === itemId ? { ...p, progress } : p)));

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setNotice(null);
    const mix = postSelectionProblem(picked.map((p) => p.file));
    if (mix) return setProblems([selectionText(mix)]);
    if (captionTooLong(caption))
      return setProblems([t("errors.captionLong", { max: POST_CAPTION_MAX })]);
    setProblems([]);
    setBusy(true);
    const keys: string[] = [];
    for (const item of picked) {
      setProgress(item.id, 0);
      const sent = await uploadPostFile(item.file, (f) => setProgress(item.id, f));
      if (!sent.ok) {
        setBusy(false);
        return setProblems([serverText(sent.error)]);
      }
      setProgress(item.id, 1);
      keys.push(sent.key);
    }
    let posterKey: string | null = null;
    const video = picked.find((p) => isPostVideoType(p.file.type));
    if (video) {
      // The poster is extra: a clip the browser cannot draw is published without one.
      const poster = await capturePoster(video.file);
      if (poster && poster.size <= POST_PHOTO_MAX_BYTES) {
        const sent = await uploadPostFile(
          new File([poster], "poster.jpg", { type: "image/jpeg" }),
          () => {},
        );
        if (sent.ok) posterKey = sent.key;
      }
    }
    const result = await publishPost({
      keys,
      posterKey,
      caption: normalizeCaption(caption),
      aiGenerated: ai,
    });
    setBusy(false);
    if (!result.ok) {
      setPicked((list) => list.map((p) => ({ ...p, progress: null })));
      return setProblems([serverText(result.error)]);
    }
    picked.forEach(release);
    setPicked([]);
    setCaption("");
    setAi(false);
    setNotice(t("published"));
    onPublished(result.post);
  }

  const isVideo = picked.some((p) => isPostVideoType(p.file.type));
  const count = caption.trim().length;

  return (
    <form
      noValidate
      onSubmit={onSubmit}
      aria-labelledby={`${id}-title`}
      className="flex flex-col gap-4 rounded-lg border bg-card p-4 sm:p-6"
    >
      <h2 id={`${id}-title`} className="text-xl">
        {t("newTitle")}
      </h2>

      <label
        htmlFor={`${id}-file`}
        className="flex cursor-pointer flex-col items-center gap-2 rounded-lg border-2 border-dashed px-4 py-6 text-center text-sm has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/50"
      >
        <ImagePlus aria-hidden className="size-6 text-gold-text" />
        <span className="font-medium">{t("pick")}</span>
        <span id={`${id}-file-hint`} className="text-xs text-muted-foreground">
          {t("pickHint", limits)}
        </span>
      </label>
      <input
        id={`${id}-file`}
        type="file"
        multiple
        accept={ACCEPT}
        className="sr-only"
        disabled={busy}
        aria-label={t("pick")}
        aria-describedby={`${id}-file-hint`}
        onChange={(e) => void onPick(e)}
      />

      {picked.length > 0 && (
        <section aria-label={t("preview")} className="flex flex-col gap-2">
          <p className="text-sm font-medium">{t("preview")}</p>
          <ol className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {picked.map((item, i) => (
              <li key={item.id} className="flex flex-col gap-2">
                <div className="relative aspect-[3/4] overflow-hidden rounded-md bg-muted">
                  {isVideo ? (
                    <video
                      src={item.url}
                      controls
                      muted
                      playsInline
                      preload="metadata"
                      aria-label={t("videoPreview")}
                      className="size-full object-contain"
                    />
                  ) : (
                    <Image
                      src={item.url}
                      alt={t("photoAlt", { n: i + 1 })}
                      fill
                      unoptimized
                      sizes="(min-width: 1024px) 20vw, 50vw"
                      className="object-cover"
                    />
                  )}
                  {item.progress !== null && (
                    <div className="absolute inset-x-0 bottom-0 bg-background/85 px-2 py-1">
                      <progress
                        max={1}
                        value={item.progress}
                        aria-label={t("uploading", {
                          name: item.file.name,
                          percent: Math.round(item.progress * 100),
                        })}
                        className="h-1.5 w-full accent-primary"
                      />
                    </div>
                  )}
                </div>
                <div className="flex flex-wrap gap-1">
                  {!isVideo && picked.length > 1 && (
                    <>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        disabled={busy || i === 0}
                        aria-label={t("moveUpOf", { n: i + 1 })}
                        onClick={() => setPicked((list) => move(list, i, i - 1))}
                      >
                        <ArrowUp aria-hidden />
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        disabled={busy || i === picked.length - 1}
                        aria-label={t("moveDownOf", { n: i + 1 })}
                        onClick={() => setPicked((list) => move(list, i, i + 1))}
                      >
                        <ArrowDown aria-hidden />
                      </Button>
                    </>
                  )}
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    disabled={busy}
                    aria-label={t("removeFile", { name: item.file.name })}
                    onClick={() => remove(item)}
                  >
                    <X aria-hidden />
                  </Button>
                </div>
              </li>
            ))}
          </ol>
        </section>
      )}

      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-caption`}>{t("caption")}</Label>
        <textarea
          id={`${id}-caption`}
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
          rows={3}
          disabled={busy}
          aria-describedby={`${id}-caption-hint ${id}-caption-count`}
          aria-invalid={count > POST_CAPTION_MAX || undefined}
          className="rounded-md border border-input bg-background px-3 py-2 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive"
        />
        <div className="flex justify-between gap-3 text-xs text-muted-foreground">
          <span id={`${id}-caption-hint`}>{t("captionHint")}</span>
          <span
            id={`${id}-caption-count`}
            className={count > POST_CAPTION_MAX ? "text-destructive tabular-nums" : "tabular-nums"}
          >
            {t("captionCount", { count, max: POST_CAPTION_MAX })}
          </span>
        </div>
      </div>

      <label htmlFor={`${id}-ai`} className="flex items-start gap-3 text-sm">
        <input
          id={`${id}-ai`}
          type="checkbox"
          checked={ai}
          onChange={(e) => setAi(e.target.checked)}
          disabled={busy}
          className="mt-0.5 size-5 shrink-0 accent-primary"
        />
        <span>{t("aiLabel")}</span>
      </label>

      {problems.length > 0 && (
        <ul role="alert" className="flex flex-col gap-1 text-sm text-destructive">
          {problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
      {notice && (
        <p role="status" className="text-sm text-muted-foreground">
          {notice}
        </p>
      )}

      <Button type="submit" size="lg" disabled={busy} className="self-start">
        {busy ? <Loader2 aria-hidden className="animate-spin" /> : <Send aria-hidden />}
        {busy ? t("publishing") : t("publish")}
      </Button>
    </form>
  );
}

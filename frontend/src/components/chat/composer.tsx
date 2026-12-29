"use client";

import { Camera, ImagePlus, Loader2, SendHorizontal, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useEffectEvent, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { DRAFT_PHOTO_TYPES } from "@/lib/merchant/bulk";
import { MESSAGE_MAX } from "@/lib/merchant/chat/understand";
import type { PreparedPhoto } from "@/lib/merchant/chat/photo";
import { cn } from "cn";

export type PickedPhoto = PreparedPhoto & { key: string; url: string; kind: "PHOTO" | "CAMERA" };

export const MAX_AT_ONCE = 10;
export const PHOTO_ACCEPT = DRAFT_PHOTO_TYPES.join(",");

/** Reads the picked files one after another (a phone photo needs a lot of memory); null for one that cannot be read. */
export async function readPhotos(
  files: File[],
  kind: PickedPhoto["kind"],
  each: (photo: PickedPhoto | null) => void,
) {
  const { preparePhoto } = await import("@/lib/merchant/chat/photo");
  for (const file of files) {
    const ready = await preparePhoto(file);
    each(
      ready && { ...ready, kind, key: crypto.randomUUID(), url: URL.createObjectURL(ready.blob) },
    );
  }
}

/** The one input bar of the chat: text, photos from the gallery or the camera, and send. */
export function Composer({
  onSend,
  photos: withPhotos = true,
  captionHint,
  busy,
  inputMode,
  autoComplete,
  placeholder,
}: {
  onSend: (text: string, photos: PickedPhoto[]) => void;
  photos?: boolean;
  /** The placeholder while photos wait for their caption. */
  captionHint?: string;
  busy?: boolean;
  inputMode?: "text" | "tel" | "numeric";
  autoComplete?: string;
  placeholder?: string;
}) {
  const t = useTranslations("Chat.input");
  const [text, setText] = useState("");
  const [photos, setPhotos] = useState<PickedPhoto[]>([]);
  const [reading, setReading] = useState(0);
  const [problem, setProblem] = useState("");
  const [over, setOver] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const problemId = useId();
  const filled = text.trim() !== "" || photos.length > 0;

  async function pick(list: Iterable<File> | null, kind: PickedPhoto["kind"]) {
    const files = [...(list ?? [])];
    if (files.length === 0) return;
    const room = Math.max(0, MAX_AT_ONCE - photos.length - reading);
    const taken = files.slice(0, room);
    setProblem(files.length > room ? t("tooMany", { max: MAX_AT_ONCE }) : "");
    setReading((n) => n + taken.length);
    let bad = 0;
    await readPhotos(taken, kind, (photo) => {
      setReading((n) => n - 1);
      if (photo) setPhotos((all) => [...all, photo]);
      else setProblem(t("unreadable", { count: ++bad }));
    });
    area.current?.focus();
  }

  // Photos dropped anywhere on the chat; without this the browser would leave the page to open the file.
  const drop = useEffectEvent((files: FileList) => void pick(files, "PHOTO"));
  useEffect(() => {
    const page = form.current?.closest<HTMLElement>("[data-chat-page]") ?? form.current;
    if (!page || !withPhotos) return;
    const withFiles = (e: DragEvent) => e.dataTransfer?.types.includes("Files") ?? false;
    const onOver = (e: DragEvent) => {
      if (!withFiles(e)) return;
      e.preventDefault();
      setOver(true);
    };
    const onLeave = (e: DragEvent) => {
      if (!page.contains(e.relatedTarget as Node | null)) setOver(false);
    };
    const onDrop = (e: DragEvent) => {
      if (!withFiles(e)) return;
      e.preventDefault();
      setOver(false);
      drop(e.dataTransfer!.files);
    };
    page.addEventListener("dragover", onOver);
    page.addEventListener("dragleave", onLeave);
    page.addEventListener("drop", onDrop);
    return () => {
      page.removeEventListener("dragover", onOver);
      page.removeEventListener("dragleave", onLeave);
      page.removeEventListener("drop", onDrop);
    };
  }, [withPhotos]);

  function send() {
    if (!filled || reading > 0 || busy) return;
    onSend(text, photos);
    setText("");
    setPhotos([]);
    setProblem("");
    if (area.current) area.current.style.height = "";
    area.current?.focus();
  }

  return (
    <form
      ref={form}
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
      className="flex flex-col gap-2"
    >
      {over && (
        <div className="pointer-events-none absolute inset-3 z-10 flex items-center justify-center rounded-2xl border-2 border-dashed border-gold bg-background/90 p-6 text-center text-xl">
          {t("drop")}
        </div>
      )}
      {(photos.length > 0 || reading > 0) && (
        <ul className="flex gap-2 overflow-x-auto p-1" aria-label={t("photos")}>
          {photos.map((p, i) => (
            <li key={p.key} className="relative shrink-0">
              {/* A local object URL: nothing for the image optimizer. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.url} alt="" className="size-24 rounded-lg border object-cover" />
              <button
                type="button"
                aria-label={t("remove", { n: i + 1 })}
                onClick={() => {
                  URL.revokeObjectURL(p.url);
                  setPhotos((all) => all.filter((x) => x !== p));
                }}
                className="absolute top-0 right-0 flex size-11 items-start justify-end p-1 outline-none"
              >
                <span className="flex size-7 items-center justify-center rounded-full border bg-card">
                  <X aria-hidden className="size-4" />
                </span>
              </button>
            </li>
          ))}
          {reading > 0 && (
            <li
              role="status"
              className="flex size-24 shrink-0 items-center justify-center rounded-lg border border-dashed"
            >
              <Loader2 aria-hidden className="size-5 animate-spin text-muted-foreground" />
              <span className="sr-only">{t("preparing")}</span>
            </li>
          )}
        </ul>
      )}
      {problem && (
        <p id={problemId} role="alert" className="px-1 text-sm text-destructive">
          {problem}
        </p>
      )}
      <div className="flex items-end gap-1">
        {withPhotos && (
          <>
            <Button
              type="button"
              variant="ghost"
              aria-label={t("photos")}
              onClick={() => gallery.current?.click()}
              className="size-11 rounded-full p-0"
            >
              <ImagePlus aria-hidden className="size-6" />
            </Button>
            <input
              ref={gallery}
              type="file"
              accept={PHOTO_ACCEPT}
              multiple
              hidden
              data-testid="chat-gallery"
              onChange={(e) => {
                void pick(e.target.files, "PHOTO");
                e.target.value = "";
              }}
            />
            <input
              ref={camera}
              type="file"
              accept="image/*"
              capture="environment"
              hidden
              onChange={(e) => {
                void pick(e.target.files, "CAMERA");
                e.target.value = "";
              }}
            />
          </>
        )}
        <textarea
          ref={area}
          rows={1}
          value={text}
          maxLength={MESSAGE_MAX}
          inputMode={inputMode}
          autoComplete={autoComplete ?? "off"}
          aria-label={t("label")}
          aria-describedby={problem ? problemId : undefined}
          placeholder={
            photos.length > 0 && captionHint ? captionHint : (placeholder ?? t("placeholder"))
          }
          onChange={(e) => {
            setText(e.target.value);
            // Grows with the text up to about five lines.
            e.target.style.height = "auto";
            e.target.style.height = `${Math.min(e.target.scrollHeight + 2, 136)}px`;
          }}
          onPaste={(e) => {
            // Text from an office program comes with a picture of itself: that is still text.
            if (!withPhotos || e.clipboardData.getData("text/plain")) return;
            const images = [...e.clipboardData.files].filter((f) => f.type.startsWith("image/"));
            if (images.length === 0) return;
            e.preventDefault();
            void pick(images, "PHOTO");
          }}
          onKeyDown={(e) => {
            // On a phone Enter is a new line, as in any messenger; with a keyboard it sends.
            if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
            if (window.matchMedia("(pointer: coarse)").matches && withPhotos) return;
            e.preventDefault();
            send();
          }}
          className="max-h-34 min-h-11 min-w-0 flex-1 resize-none rounded-3xl border border-input bg-background px-4 py-2.5 text-base leading-snug outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        />
        {withPhotos && !filled && (
          <Button
            type="button"
            variant="ghost"
            aria-label={t("camera")}
            onClick={() => camera.current?.click()}
            className="size-11 rounded-full p-0"
          >
            <Camera aria-hidden className="size-6" />
          </Button>
        )}
        <Button
          type="submit"
          aria-label={t("send")}
          disabled={!filled || reading > 0 || busy}
          className={cn("size-11 rounded-full p-0", withPhotos && !filled && "hidden")}
        >
          {busy ? (
            <Loader2 aria-hidden className="size-5 animate-spin" />
          ) : (
            <SendHorizontal aria-hidden className="size-5" />
          )}
        </Button>
      </div>
    </form>
  );
}

"use client";

import { FolderOpen, Loader2, Upload } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useRouter } from "@/i18n/navigation";
import { isMessage } from "@/lib/api/problem";
import { sendJson } from "@/lib/merchant/client";
import { readPackage, type SamplePackage } from "@/lib/samples/package";
import { sendPhoto, sendVideo } from "@/lib/samples/upload";
import type { SampleImportResult, SampleProblem } from "@/types/sample";

type Store = SampleImportResult["stores"][number];

/** Uploads at the same time: one slow file does not hold the rest. */
const PARALLEL = 3;

/**
 * A package of sample stores (#646): the folder is read here, the server says what would change, and only then
 * anything is saved. The same package again changes nothing and uploads only the files that are missing.
 */
export function SamplesImport() {
  const t = useTranslations("Admin.samples.import");
  const ta = useTranslations("Admin.errors");
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [pack, setPack] = useState<SamplePackage | null>(null);
  const [plan, setPlan] = useState<Store[] | null>(null);
  const [busy, setBusy] = useState<"reading" | "saving" | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [message, setMessage] = useState<{ text: string; failed: boolean } | null>(null);

  const fail = (text: string) => setMessage({ text, failed: true });
  const reason = (form: string | undefined) => {
    if (form && isMessage(form)) return form;
    return ta(form === "network" || form === "unavailable" ? form : "server");
  };

  async function read(files: File[]) {
    setPack(null);
    setPlan(null);
    setProgress(null);
    setMessage(null);
    if (files.length === 0) return;
    setBusy("reading");
    try {
      const found = await readPackage(files);
      if ("error" in found) return fail(t(`errors.${found.error}`));
      setPack(found);
      if (found.stores.length === 0) return setPlan([]);
      const answer = await sendJson<SampleImportResult>("POST", "/api/admin/sample-stores/import", {
        dryRun: true,
        stores: found.stores,
      });
      if (!answer.ok) return fail(reason(answer.errors.form));
      setPlan(answer.data.stores);
    } catch {
      fail(t("errors.unreadable"));
    } finally {
      setBusy(null);
    }
  }

  async function save() {
    if (!pack) return;
    setBusy("saving");
    setMessage(null);
    const answer = await sendJson<SampleImportResult>("POST", "/api/admin/sample-stores/import", {
      dryRun: false,
      stores: pack.stores,
    });
    if (!answer.ok) {
      setBusy(null);
      return fail(reason(answer.errors.form));
    }
    setPlan(answer.data.stores);
    const send =
      <T extends { sha256: string }>(upload: (item: T, file: File) => Promise<boolean>) =>
      (item: T) =>
      async () => {
        const file = pack.files.get(item.sha256);
        return file ? upload(item, file) : false;
      };
    // Photos first: a page without a video is complete, one without photos is not.
    const queue = [
      ...answer.data.stores.flatMap((s) => s.missing.map(send(sendPhoto))),
      ...answer.data.stores.flatMap((s) => s.missingVideos.map(send(sendVideo))),
    ];
    const total = queue.length;
    let done = 0;
    let failed = 0;
    setProgress({ done, total });
    const work = async () => {
      for (let next = queue.shift(); next; next = queue.shift()) {
        if (!(await next())) failed++;
        setProgress({ done: ++done, total });
      }
    };
    await Promise.all(Array.from({ length: PARALLEL }, work));
    setBusy(null);
    setMessage(
      failed > 0
        ? { text: t("filesFailed", { count: failed }), failed: true }
        : { text: t("done"), failed: false },
    );
    router.refresh();
  }

  const problem = (p: SampleProblem) =>
    t("problem", {
      ref: p.ref ?? "",
      field: p.field,
      what: t(`codes.${CODES.includes(p.code as Code) ? (p.code as Code) : "invalid"}`),
    });
  const rows: Pick<Store, "slug" | "name" | "state" | "errors">[] = [
    ...(pack?.broken ?? []).map((b) => ({ ...b, state: "FAILED" as const })),
    ...(plan ?? []),
  ];
  const changes = plan?.some(
    (s) => s.state === "NEW" || s.state === "CHANGED" || s.photosToUpload || s.videosToUpload,
  );

  return (
    <section aria-labelledby="samples-import" className="flex flex-col gap-4 rounded-lg border p-4">
      <div className="flex flex-col gap-1">
        <h2 id="samples-import" className="text-xl">
          {t("title")}
        </h2>
        <p className="max-w-prose text-sm text-muted-foreground">{t("text")}</p>
      </div>
      <input
        ref={input}
        type="file"
        multiple
        hidden
        // A folder: the photos are found by the paths in products.csv.
        {...{ webkitdirectory: "" }}
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = "";
          void read(files);
        }}
      />
      <Button
        type="button"
        variant="outline"
        size="lg"
        className="self-start"
        disabled={busy !== null}
        onClick={() => input.current?.click()}
      >
        {busy === "reading" ? (
          <Loader2 aria-hidden className="animate-spin" />
        ) : (
          <FolderOpen aria-hidden />
        )}
        {busy === "reading" ? t("reading") : t("choose")}
      </Button>
      {plan && rows.length > 0 && (
        <ul className="flex flex-col divide-y rounded-lg border" aria-label={t("preview")}>
          {rows.map((s, i) => {
            const full = plan.find((p) => p === s);
            const waiting = pack?.stores.find((p) => p.slug === s.slug)?.waiting.length;
            return (
              <li key={`${s.slug}-${i}`} className="flex flex-col gap-1 p-3 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold">{s.name || s.slug}</span>
                  <Badge variant={s.state === "FAILED" ? "destructive" : "secondary"}>
                    {t(`state.${s.state}`)}
                  </Badge>
                </div>
                {full && s.state !== "FAILED" && s.state !== "CLAIMED" && (
                  <p className="text-muted-foreground">
                    {t("counts", {
                      products: full.products,
                      created: full.productsNew,
                      changed: full.productsChanged,
                      photos: full.photosToUpload,
                      videos: full.videosToUpload,
                    })}{" "}
                    {t("gaps", full.gaps)}
                  </p>
                )}
                {waiting ? (
                  <p className="text-muted-foreground">
                    {t("waiting", { count: waiting })}
                    {full && full.productsHidden > 0 && (
                      <> {t("hidden", { count: full.productsHidden })}</>
                    )}
                  </p>
                ) : null}
                {s.errors.length > 0 && (
                  <ul className="list-disc pl-5 text-destructive">
                    {s.errors.map((p, n) => (
                      <li key={n}>{problem(p)}</li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {plan && (
        <Button
          type="button"
          size="lg"
          className="self-start"
          disabled={busy !== null || !changes}
          aria-busy={busy === "saving" || undefined}
          onClick={() => void save()}
        >
          {busy === "saving" ? (
            <Loader2 aria-hidden className="animate-spin" />
          ) : (
            <Upload aria-hidden />
          )}
          {t("save")}
        </Button>
      )}
      <p role="status" className="text-sm">
        {busy === "saving" && progress
          ? t("progress", progress)
          : message
            ? message.text
            : plan && !changes
              ? t("nothing")
              : ""}
      </p>
    </section>
  );
}

const CODES = [
  "required",
  "tooLong",
  "invalid",
  "unknown",
  "taken",
  "duplicate",
  "missing",
] as const;
type Code = (typeof CODES)[number];

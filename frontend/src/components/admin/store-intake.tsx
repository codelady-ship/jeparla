"use client";

import { ExternalLink, FileUp, FolderOpen, Loader2, Undo2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRef, useState, type ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Link, useRouter } from "@/i18n/navigation";
import { isMessage } from "@/lib/api/problem";
import type { ChatOptions } from "@/lib/merchant/chat/understand";
import { notices } from "@/lib/notice";
import {
  IntakeError,
  matchStore,
  mergeStore,
  cellsOf,
  pageAt,
  planFiles,
  readPart,
  saveEdited,
  saveStore,
  undoImport,
  type Files,
  type Imported,
  type ReadStore,
} from "@/lib/samples/intake";
import type { PackageProduct, PackageStore } from "@/lib/samples/package";
import type { SampleMatch } from "@/types/sample";
import { Field, fieldClass } from "./admin-dialog";

type Question =
  | { kind: "NAME"; suggestion: string; answer: (name: string | null) => void }
  | {
      kind: "UNSURE" | "JOINED_NAME";
      name: string;
      answer: (choice: "same" | "other" | null) => void;
    };
type Failure = { name: string; why: string };

const ACCEPT =
  "application/pdf,image/jpeg,image/png,image/webp,image/heic,image/heif,video/mp4,video/webm,.csv,.xlsx,.txt";
const PASSED_ON = ["network", "unavailable", "sessionExpired", "rateLimited"] as const;

/**
 * The one way in for a store the admin has files of (#646): a PDF, a folder or photos. They are read, saved and open on
 * the site in one step; what was left out, corrections and the way back come after it.
 */
export function StoreIntake({ options }: { options: ChatOptions }) {
  const t = useTranslations("Admin.samples.intake");
  const te = useTranslations("Admin.errors");
  const router = useRouter();
  const filesInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [question, setQuestion] = useState<Question | null>(null);
  const [done, setDone] = useState<Imported[]>([]);
  const [failures, setFailures] = useState<Failure[]>([]);

  const why = (e: unknown): string => {
    const code = e instanceof IntakeError ? e.code : "unreadable";
    if (isMessage(code)) return code;
    if (code.startsWith("package.")) return t("errors.package");
    if (code.startsWith("cell:")) return t("errors.cell", { what: code.slice(5) });
    if (code === "claimed") return t("errors.joined");
    if (code === "empty" || code === "noProducts" || code === "joined" || code === "unreadable")
      return t(`errors.${code}`);
    return te((PASSED_ON as readonly string[]).includes(code) ? (code as "network") : "server");
  };

  function ask<T>(make: (answer: (value: T) => void) => Question): Promise<T> {
    return new Promise((resolve) =>
      setQuestion(
        make((value) => {
          setQuestion(null);
          resolve(value);
        }),
      ),
    );
  }

  /** Null when the admin leaves this store out. */
  async function one(read: ReadStore, files: Files): Promise<Imported | null> {
    if (read.products.length === 0) throw new IntakeError("noProducts");
    let match: SampleMatch | null;
    let store: PackageStore;
    const notes = [...read.notes];
    const progress = (d: number, total: number) =>
      setStatus(t("saving", { name: store.name, done: d, total }));
    if (read.strict) {
      store = read.strict;
      match = await pageAt(store.slug);
    } else {
      if (!read.facts.name) {
        const name = await ask<string | null>((answer) => ({
          kind: "NAME",
          suggestion: read.hint,
          answer,
        }));
        if (!name) return null;
        read = { ...read, facts: { ...read.facts, name } };
      }
      match = await matchStore(read.facts);
      let { slug } = match;
      if (match.state === "JOINED") throw new IntakeError("joined");
      if (match.state === "UNSURE" || match.state === "JOINED_NAME") {
        const { state: kind, name } = match;
        const choice = await ask<"same" | "other" | null>((answer) => ({
          kind,
          name: name ?? "",
          answer,
        }));
        if (choice === null) return null;
        if (choice === "other") {
          slug = match.otherSlug ?? slug;
          match = null;
        }
      }
      const merged = mergeStore(read, slug, match?.page ? cellsOf(match.page) : null);
      store = merged.store;
      if (merged.tooMany) notes.push({ code: "tooMany", what: String(merged.tooMany) });
    }
    progress(0, 0);
    return saveStore(store, match, files, Boolean(read.strict), notes, progress);
  }

  async function run(chosen: File[]) {
    if (chosen.length === 0) return;
    setBusy(true);
    setFailures([]);
    const failed = (name: string, e: unknown) =>
      setFailures((all) => [...all, { name, why: why(e) }]);
    let name = chosen[0].name;
    try {
      setStatus(t("reading", { name }));
      const { parts, files, broken } = await planFiles(chosen);
      for (const b of broken) failed(b.name, new IntakeError(`cell:${b.problem}`));
      if (parts.length === 0 && broken.length === 0) throw new IntakeError("empty");
      for (const part of parts) {
        name = "files" in part ? part.name || part.files[0].name : part.hint;
        setStatus(t("reading", { name }));
        try {
          const read = "files" in part ? await readPart(part, options, files) : part;
          name = read.facts.name || name;
          const result = await one(read, files);
          if (result) setDone((all) => [result, ...all.filter((d) => d.id !== result.id)]);
        } catch (e) {
          failed(name, e);
        }
      }
    } catch (e) {
      failed(name, e);
    }
    setStatus("");
    setBusy(false);
    router.refresh();
  }

  const pick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = [...(e.target.files ?? [])];
    e.target.value = "";
    void run(files);
  };

  return (
    <section aria-labelledby="store-intake" className="flex flex-col gap-4 rounded-lg border p-4">
      <div className="flex flex-col gap-1">
        <h2 id="store-intake" className="text-xl">
          {t("title")}
        </h2>
        <p className="max-w-prose text-sm text-muted-foreground">{t("text")}</p>
      </div>
      <input ref={filesInput} type="file" multiple hidden accept={ACCEPT} onChange={pick} />
      <input
        ref={folderInput}
        type="file"
        multiple
        hidden
        {...{ webkitdirectory: "" }}
        onChange={pick}
      />
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <Button
          type="button"
          size="lg"
          disabled={busy}
          onClick={() => filesInput.current?.click()}
        >
          <FileUp aria-hidden />
          {t("files")}
        </Button>
        {/* Phones cannot choose a folder: there many photos are chosen at once. */}
        <Button
          type="button"
          variant="outline"
          size="lg"
          disabled={busy}
          className="pointer-coarse:hidden"
          onClick={() => folderInput.current?.click()}
        >
          <FolderOpen aria-hidden />
          {t("folder")}
        </Button>
      </div>
      {question && <Ask key={question.kind} question={question} />}
      <div role="status" className="text-sm empty:hidden">
        {busy && !question && (
          <span className="flex items-start gap-2">
            <Loader2 aria-hidden className="mt-0.5 size-4 shrink-0 animate-spin" />
            <span className="min-w-0 break-words">
              {status} {t("stay")}
            </span>
          </span>
        )}
      </div>
      {failures.length > 0 && (
        <ul role="alert" className="flex flex-col gap-1 text-sm text-destructive">
          {failures.map((f, i) => (
            <li key={i} className="break-words">
              {t("failed", f)}
            </li>
          ))}
        </ul>
      )}
      {done.length > 0 && (
        <div className="flex flex-col gap-3">
          <h3 className="font-sans text-base font-semibold">{t("results")}</h3>
          <ul className="flex flex-col gap-3">
            {done.map((d) => (
              <Result
                key={d.id}
                done={d}
                options={options}
                disabled={busy}
                onChange={(next) =>
                  setDone((all) =>
                    all.flatMap((x) => (x.id !== d.id ? [x] : next === null ? [] : [next])),
                  )
                }
              />
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

/** The one thing the files do not say: the name, or whether a store is the one we have. */
function Ask({ question: q }: { question: Question }) {
  const t = useTranslations("Admin.samples.intake");
  const [name, setName] = useState(q.kind === "NAME" ? q.suggestion.slice(0, 80) : "");
  if (q.kind === "NAME")
    return (
      <form
        className="flex flex-col gap-3 rounded-lg border border-gold-text/40 p-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim().length >= 2) q.answer(name.trim());
        }}
      >
        <p className="text-sm font-medium">{t("ask.NAME")}</p>
        <Field label={t("name")}>
          {(props) => (
            <input
              {...props}
              autoFocus
              required
              minLength={2}
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={fieldClass}
            />
          )}
        </Field>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" size="lg">
            {t("go")}
          </Button>
          <Button type="button" size="lg" variant="outline" onClick={() => q.answer(null)}>
            {t("skip")}
          </Button>
        </div>
      </form>
    );
  return (
    <div role="alert" className="flex flex-col gap-3 rounded-lg border border-gold-text/40 p-3">
      <p className="text-sm font-medium break-words">{t(`ask.${q.kind}`, { name: q.name })}</p>
      <div className="flex flex-wrap gap-2">
        {q.kind === "UNSURE" && (
          <Button type="button" size="lg" onClick={() => q.answer("same")}>
            {t("same")}
          </Button>
        )}
        <Button
          type="button"
          size="lg"
          variant={q.kind === "UNSURE" ? "outline" : "default"}
          onClick={() => q.answer("other")}
        >
          {t("other")}
        </Button>
        <Button type="button" size="lg" variant="outline" onClick={() => q.answer(null)}>
          {t("skip")}
        </Button>
      </div>
    </div>
  );
}

function Result({
  done: d,
  options,
  disabled,
  onChange,
}: {
  done: Imported;
  options: ChatOptions;
  disabled: boolean;
  /** Null when the import was undone. */
  onChange: (next: Imported | null) => void;
}) {
  const t = useTranslations("Admin.samples.intake");
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const { store } = d;

  async function undo() {
    setBusy(true);
    const ok = await undoImport(d);
    setBusy(false);
    notices.show(ok ? t("undone", { name: store.name }) : t("undoFailed"));
    if (ok) onChange(null);
    router.refresh();
  }

  return (
    <li className="flex min-w-0 flex-col gap-3 rounded-lg border p-3 text-sm sm:p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="min-w-0 text-base font-semibold break-words">{store.name}</span>
        <Badge variant={d.open ? "default" : "outline"} className="h-auto whitespace-normal">
          {t(!d.open ? "hiddenPage" : d.wasOpen ? "updated" : "opened")}
        </Badge>
      </div>
      <p>{t("added", { count: d.added.length, all: store.products.length })}</p>
      {!store.whatsapp && !store.instagram && (
        <p className="text-destructive">{t("noContact")}</p>
      )}
      {Object.values(d.gaps).some(Boolean) && (
        <p className="text-muted-foreground">{t("gaps", d.gaps)}</p>
      )}
      {d.failedFiles > 0 && (
        <p className="text-destructive">{t("filesFailed", { count: d.failedFiles })}</p>
      )}
      {d.notes.length > 0 && (
        <Fold label={t("notesTitle", { count: d.notes.length })}>
          <ul className="flex list-disc flex-col gap-1 pl-5">
            {d.notes.map((n, i) => (
              <li key={i} className="break-words">
                {t(`notes.${n.code}`, { what: n.what })}
              </li>
            ))}
          </ul>
        </Fold>
      )}
      <Fold label={t("edit")}>
        <Edit done={d} options={options} onSaved={(next) => onChange({ ...d, store: next })} />
      </Fold>
      <div className="flex flex-wrap gap-2">
        <Link
          href={d.open ? `/stores/${store.slug}` : `/admin/stores/samples/${d.id}`}
          prefetch={false}
          className={buttonVariants({ size: "lg" })}
        >
          <ExternalLink aria-hidden />
          {t("view")}
        </Link>
        <Button
          type="button"
          size="lg"
          variant="outline"
          disabled={disabled || busy}
          aria-busy={busy || undefined}
          className="h-auto min-h-11 whitespace-normal"
          onClick={() => void undo()}
        >
          {busy ? <Loader2 aria-hidden className="animate-spin" /> : <Undo2 aria-hidden />}
          {t("undo")}
        </Button>
      </div>
    </li>
  );
}

const Fold = ({ label, children }: { label: string; children: ReactNode }) => (
  <details className="rounded-md border">
    <summary className="flex min-h-11 cursor-pointer items-center px-3 font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
      {label}
    </summary>
    <div className="border-t p-3">{children}</div>
  </details>
);

const METALS = ["GOLD", "SILVER", "PLATINUM", "PALLADIUM"] as const;
type Key = keyof typeof WIDE;
const WIDE = {
  nameAz: true,
  category: false,
  metal: false,
  material: false,
  fineness: false,
  weightGrams: false,
  size: false,
  price: false,
};

function Edit({
  done,
  options,
  onSaved,
}: {
  done: Imported;
  options: ChatOptions;
  onSaved: (store: PackageStore) => void;
}) {
  const t = useTranslations("Admin.samples.intake");
  const ts = useTranslations("Admin.samples.fields");
  const tm = useTranslations("Admin.metal");
  const te = useTranslations("Admin.errors");
  const router = useRouter();
  const [store, setStore] = useState(done.store);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const setProduct = (ref: string, change: Partial<PackageProduct>) =>
    setStore((s) => ({
      ...s,
      products: s.products.map((p) => (p.ref === ref ? { ...p, ...change } : p)),
    }));

  async function save() {
    setBusy(true);
    const problem = await saveEdited(done, store);
    setBusy(false);
    setError(
      problem === null
        ? ""
        : problem.startsWith("cell:")
          ? t("errors.cell", { what: problem.slice(5) })
          : isMessage(problem)
            ? problem
            : te("server"),
    );
    if (problem !== null) return;
    onSaved(store);
    notices.show(t("saved"));
    router.refresh();
  }

  const choices = (p: PackageProduct, key: Key): { value: string; label: string }[] | null => {
    if (key === "category") return options.categories;
    if (key === "metal") return METALS.map((m) => ({ value: m, label: tm(m) }));
    if (key === "material") return options.materials;
    if (key === "fineness")
      return options.finenesses
        .filter((f) => f.metal === p.metal)
        .map((f) => ({ value: String(f.fineness), label: f.label }));
    return null;
  };

  return (
    <form
      noValidate
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <fieldset className="grid min-w-0 gap-3 sm:grid-cols-2">
        <legend className="mb-2 font-semibold">{t("storeInfo")}</legend>
        {(["name", "instagram", "whatsapp", "city", "address"] as const).map((key) => (
          <Field key={key} label={ts(key)}>
            {(props) => (
              <input
                {...props}
                type={key === "whatsapp" ? "tel" : "text"}
                value={store[key]}
                onChange={(e) => setStore((s) => ({ ...s, [key]: e.target.value }))}
                className={fieldClass}
              />
            )}
          </Field>
        ))}
      </fieldset>
      {store.products.map((p) => (
        <fieldset key={p.ref} className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <legend className="mb-2 font-semibold break-words">
            {p.ref} {p.nameAz}
          </legend>
          {(Object.keys(WIDE) as Key[]).map((key) => {
            const list = choices(p, key);
            return (
              <div key={key} className={WIDE[key] ? "min-w-0 sm:col-span-2" : "min-w-0"}>
                <Field label={t(`fields.${key}`)}>
                  {(props) =>
                    list ? (
                      <select
                        {...props}
                        value={p[key]}
                        onChange={(e) =>
                          setProduct(p.ref, {
                            [key]: e.target.value,
                            // A fineness is of one metal, and a piece has a metal or a material.
                            ...(key === "metal" && { fineness: "", material: "" }),
                            ...(key === "material" && { fineness: "", metal: "" }),
                          })
                        }
                        className={fieldClass}
                      >
                        <option value="">{t("unknown")}</option>
                        {/* A group like "rings" is no choice of the list, but a product may have it. */}
                        {p[key] && !list.some((c) => c.value === p[key]) && (
                          <option value={p[key]}>{p[key]}</option>
                        )}
                        {list.map((c) => (
                          <option key={c.value} value={c.value}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        {...props}
                        inputMode={key === "price" || key === "weightGrams" ? "decimal" : undefined}
                        value={p[key]}
                        onChange={(e) => setProduct(p.ref, { [key]: e.target.value })}
                        className={fieldClass}
                      />
                    )
                  }
                </Field>
              </div>
            );
          })}
        </fieldset>
      ))}
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" size="lg" className="self-start" disabled={busy}>
        {busy && <Loader2 aria-hidden className="animate-spin" />}
        {t("save")}
      </Button>
    </form>
  );
}

"use client";

import {
  Check,
  ChevronDown,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  ImageOff,
  Link2,
  Plus,
  Trash2,
  Unlink,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import Image from "next/image";
import { useState } from "react";
import { z } from "zod";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Link, useRouter } from "@/i18n/navigation";
import { sampleStoreSchema } from "@/lib/admin/samples";
import { isMessage } from "@/lib/api/problem";
import { bakuStamp } from "@/lib/baku-time";
import { sendJson } from "@/lib/merchant/client";
import { notices } from "@/lib/notice";
import { SELLER_KINDS } from "@/types/merchant";
import type { AdminSampleStore } from "@/types/sample";
import { AdminDialog, Field, fieldClass, useAdminForm } from "./admin-dialog";
import type { ChatOptions } from "@/lib/merchant/chat/understand";
import { StoreIntake } from "./store-intake";

const API = "/api/admin/sample-stores";
type Issued = { url: string; expiresAt: string };

/** Sample stores (#646): import, open, hide, delete, and the one-time link that hands a page to its store. */
export function SamplesPanel({
  samples,
  options,
}: {
  samples: AdminSampleStore[];
  options: ChatOptions;
}) {
  const t = useTranslations("Admin.samples");
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<AdminSampleStore | null>(null);
  const [busy, setBusy] = useState(false);
  /** Links are shown once: they live here until the page is left. */
  const [links, setLinks] = useState<Record<number, Issued>>({});
  const remove = useAdminForm();

  const failed = (form?: string) => notices.show(form && isMessage(form) ? form : t("failed"));

  async function call(method: string, path: string, body: unknown, done: string) {
    setBusy(true);
    const result = await sendJson(method, `${API}/${path}`, body);
    setBusy(false);
    if (!result.ok) return failed(result.errors.form);
    notices.show(done);
    router.refresh();
  }

  async function issue(targets: AdminSampleStore[]) {
    setBusy(true);
    for (const s of targets) {
      const result = await sendJson<Issued>("POST", `${API}/${s.id}/link`, {});
      if (!result.ok) {
        failed(result.errors.form);
        break;
      }
      setLinks((all) => ({ ...all, [s.id]: result.data }));
    }
    setBusy(false);
    router.refresh();
  }

  async function revoke(s: AdminSampleStore) {
    await call("DELETE", `${s.id}/link`, {}, t("linkRevoked"));
    setLinks(({ [s.id]: _gone, ...rest }) => rest);
  }

  async function removeForever() {
    if (!removing) return;
    const done = await remove.submit("DELETE", `${API}/${removing.id}`, z.unknown(), {});
    if (done === null) return;
    setRemoving(null);
    notices.show(t("removed"));
    router.refresh();
  }

  const waiting = samples.filter((s) => s.status === "OPEN" && !s.claim && !s.linkExpiresAt);

  return (
    <div className="flex flex-col gap-6">
      <StoreIntake options={options} />
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="lg" onClick={() => setAdding(true)}>
          <Plus aria-hidden />
          {t("add")}
        </Button>
        {waiting.length > 0 && (
          <Button type="button" size="lg" disabled={busy} onClick={() => void issue(waiting)}>
            <Link2 aria-hidden />
            {t("linkAll", { count: waiting.length })}
          </Button>
        )}
      </div>
      <IssuedLinks samples={samples} links={links} />
      {samples.length === 0 ? (
        <p className="rounded-lg border border-dashed p-8 text-center text-muted-foreground">
          {t("empty")}
        </p>
      ) : (
        <ul className="grid gap-4 lg:grid-cols-2">
          {samples.map((s) => (
            <SampleItem
              key={s.id}
              sample={s}
              busy={busy}
              onStatus={(open) =>
                void call("PUT", `${s.id}/status`, { open }, t(open ? "opened" : "hidden"))
              }
              onProduct={(id, open) =>
                void call(
                  "PUT",
                  `${s.id}/products/${id}/status`,
                  { open },
                  t(open ? "productShown" : "productHidden"),
                )
              }
              onRemove={() => {
                remove.setErrors({});
                setRemoving(s);
              }}
              onLink={() => void issue([s])}
              onRevoke={() => void revoke(s)}
              onDone={(id) => void call("DELETE", `${s.id}/requests/${id}`, {}, t("requestClosed"))}
            />
          ))}
        </ul>
      )}
      {adding && <AddDialog onClose={() => setAdding(false)} />}
      <AdminDialog
        open={removing !== null}
        onOpenChange={(o) => !o && setRemoving(null)}
        title={t("removeTitle", { name: removing?.page.name ?? "" })}
        description={t("removeText")}
        submitLabel={t("remove")}
        destructive
        busy={remove.busy}
        formError={remove.errors.form}
        onSubmit={() => void removeForever()}
      />
    </div>
  );
}

function SampleItem({
  sample: s,
  busy,
  onStatus,
  onProduct,
  onRemove,
  onLink,
  onRevoke,
  onDone,
}: {
  sample: AdminSampleStore;
  busy: boolean;
  onStatus: (open: boolean) => void;
  onProduct: (id: number, open: boolean) => void;
  onRemove: () => void;
  onLink: () => void;
  onRevoke: () => void;
  onDone: (requestId: number) => void;
}) {
  const t = useTranslations("Admin.samples");
  const name = s.page.name;
  const named = (action: string) => t("named", { action, name });
  const photos = s.page.products.reduce((n, p) => n + p.images.length, 0);
  const claimed = s.claim !== null && s.claim.storeStatus !== "REJECTED";
  return (
    <li className="flex flex-col gap-3 rounded-lg border p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-sans text-base font-semibold">{name}</h3>
        <Badge variant={s.status === "OPEN" ? "default" : "outline"}>
          {t(`status.${s.status}`)}
        </Badge>
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
        <dt className="text-muted-foreground">{t("contents")}</dt>
        <dd>{t("contentsValue", { products: s.page.products.length, photos })}</dd>
        <dt className="text-muted-foreground">{t("fields.whatsapp")}</dt>
        <dd className="tabular-nums">{s.whatsapp ?? t("none")}</dd>
        <dt className="text-muted-foreground">{t("fields.instagram")}</dt>
        <dd className="min-w-0">
          {s.page.instagramUrl ? (
            <a
              href={s.page.instagramUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="link-underline break-all"
            >
              {s.page.instagram}
            </a>
          ) : (
            t("none")
          )}
        </dd>
        {!claimed && (
          <>
            <dt className="text-muted-foreground">{t("link")}</dt>
            <dd>
              {s.linkExpiresAt ? t("linkUntil", { date: bakuStamp(s.linkExpiresAt) }) : t("noLink")}
            </dd>
          </>
        )}
      </dl>
      {s.claim && (
        <div className="flex flex-col gap-1 rounded-md bg-muted/50 p-3 text-sm">
          <p className="font-medium">
            {t("claimed", { date: bakuStamp(s.claim.claimedAt), store: s.claim.storeName ?? "" })}
          </p>
          <p>
            {t("claimPhone", {
              phone:
                [...new Set([s.claim.phone, s.claim.whatsapp])].filter(Boolean).join(", ") ||
                t("none"),
            })}{" "}
            {s.claim.samePhone !== null && t(s.claim.samePhone ? "samePhone" : "otherPhone")}
          </p>
          {s.claim.storeStatus === "PENDING" && (
            <Link href="/admin/stores?status=PENDING" className="self-start link-underline">
              {t("toApproval")}
            </Link>
          )}
        </div>
      )}
      {s.requests.map((r) => (
        <div key={r.id} className="flex flex-col gap-1 rounded-md border p-3 text-sm">
          <p className="font-medium">{t(`request.${r.kind}`)}</p>
          <p className="tabular-nums">
            {r.phone}, {bakuStamp(r.createdAt)}
          </p>
          {r.note && <p className="break-words">{r.note}</p>}
          <Button
            type="button"
            variant="outline"
            size="lg"
            className="self-start"
            disabled={busy}
            aria-label={named(t("requestDone"))}
            onClick={() => onDone(r.id)}
          >
            <Check aria-hidden />
            {t("requestDone")}
          </Button>
        </div>
      ))}
      {s.products.length > 0 && (
        <ProductList products={s.products} store={name} busy={busy} onShow={onProduct} />
      )}
      <div className="mt-auto flex flex-wrap gap-2">
        <Link
          href={s.status === "OPEN" ? `/stores/${s.page.slug}` : `/admin/stores/samples/${s.id}`}
          prefetch={false}
          aria-label={named(t("view"))}
          className={buttonVariants({ variant: "outline", size: "lg" })}
        >
          <ExternalLink aria-hidden />
          {t("view")}
        </Link>
        <Button
          type="button"
          size="lg"
          variant={s.status === "OPEN" ? "outline" : "default"}
          disabled={busy}
          aria-label={named(t(s.status === "OPEN" ? "hide" : "open"))}
          onClick={() => onStatus(s.status !== "OPEN")}
        >
          {s.status === "OPEN" ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
          {t(s.status === "OPEN" ? "hide" : "open")}
        </Button>
        {!claimed && (
          <Button
            type="button"
            variant="outline"
            size="lg"
            disabled={busy}
            aria-label={named(t(s.linkExpiresAt ? "renewLink" : "newLink"))}
            onClick={onLink}
          >
            <Link2 aria-hidden />
            {t(s.linkExpiresAt ? "renewLink" : "newLink")}
          </Button>
        )}
        {!claimed && s.linkExpiresAt && (
          <Button
            type="button"
            variant="outline"
            size="lg"
            disabled={busy}
            aria-label={named(t("revokeLink"))}
            onClick={onRevoke}
          >
            <Unlink aria-hidden />
            {t("revokeLink")}
          </Button>
        )}
        <Button
          type="button"
          variant="destructive"
          size="lg"
          disabled={busy}
          aria-label={named(t("remove"))}
          onClick={onRemove}
        >
          <Trash2 aria-hidden />
          {t("remove")}
        </Button>
      </div>
    </li>
  );
}

/** Each product of the page, to leave one out without touching the package. */
function ProductList({
  products,
  store,
  busy,
  onShow,
}: {
  products: AdminSampleStore["products"];
  store: string;
  busy: boolean;
  onShow: (id: number, open: boolean) => void;
}) {
  const t = useTranslations("Admin.samples");
  const locale = useLocale() as keyof AdminSampleStore["products"][number]["name"];
  const hidden = products.filter((p) => p.hiddenBy).length;
  return (
    <details className="group rounded-md border">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3 text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
        <ChevronDown
          aria-hidden
          className="size-4 shrink-0 transition-transform group-open:rotate-180"
        />
        {t("products", { count: products.length, hidden })}
        <span className="sr-only">: {store}</span>
      </summary>
      <ul className="divide-y border-t">
        {products.map((p) => {
          const title = p.name[locale] || p.name.az;
          const action = t(p.hiddenBy ? "showProduct" : "hideProduct");
          return (
            <li key={p.id} className="flex items-center gap-3 p-3 text-sm">
              {p.image ? (
                <Image
                  src={p.image}
                  alt=""
                  width={44}
                  height={44}
                  className="size-11 shrink-0 rounded-md object-cover"
                />
              ) : (
                <ImageOff aria-hidden className="size-11 shrink-0 p-2.5 text-muted-foreground" />
              )}
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="break-words">
                  <span className="text-muted-foreground tabular-nums">{p.ref}</span> {title}
                </span>
                {(p.hiddenBy || !p.image) && (
                  <span className="text-muted-foreground">
                    {t(`productState.${p.hiddenBy ?? "NO_PHOTO"}`)}
                  </span>
                )}
              </div>
              {/* Without a photo there is nothing to show. */}
              {(p.image || !p.hiddenBy) && (
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  disabled={busy}
                  aria-label={t("named", { action, name: title })}
                  onClick={() => onShow(p.id, p.hiddenBy !== null)}
                >
                  {p.hiddenBy ? <Eye aria-hidden /> : <EyeOff aria-hidden />}
                  {action}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    </details>
  );
}

/** The links just made, with the page and the WhatsApp number each belongs to, ready to be copied. */
function IssuedLinks({
  samples,
  links,
}: {
  samples: AdminSampleStore[];
  links: Record<number, Issued>;
}) {
  const t = useTranslations("Admin.samples");
  const locale = useLocale();
  const [copied, setCopied] = useState("");
  const rows = samples.filter((s) => links[s.id]);
  if (rows.length === 0) return null;
  const text = rows
    .map((s) => {
      const link = links[s.id];
      return [
        s.page.name,
        s.whatsapp ?? t("none"),
        `${new URL(link.url).origin}/${locale}/stores/${s.page.slug}`,
        link.url,
      ].join("\n");
    })
    .join("\n\n");

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(text);
    } catch {
      setCopied("");
    }
  }

  return (
    <section
      aria-labelledby="sample-links"
      className="flex flex-col gap-3 rounded-lg border border-gold-text/40 p-4"
    >
      <h2 id="sample-links" className="text-xl">
        {t("linksTitle")}
      </h2>
      <p className="max-w-prose text-sm text-muted-foreground">
        {t("linksText", { date: bakuStamp(links[rows[0].id].expiresAt) })}
      </p>
      <textarea
        readOnly
        aria-label={t("linksTitle")}
        value={text}
        rows={Math.min(16, rows.length * 5)}
        onFocus={(e) => e.currentTarget.select()}
        className="w-full rounded-lg border border-input bg-background p-2.5 font-mono text-xs outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      />
      <Button type="button" size="lg" className="self-start" onClick={() => void copy()}>
        {copied === text ? <Check aria-hidden /> : <Copy aria-hidden />}
        {copied === text ? t("copied") : t("copy")}
      </Button>
    </section>
  );
}

/** One store by hand; its products come with a package that names the same address. */
function AddDialog({ onClose }: { onClose: () => void }) {
  const t = useTranslations("Admin.samples");
  const router = useRouter();
  const form = useAdminForm();
  const [input, setInput] = useState({
    name: "",
    instagram: "",
    whatsapp: "",
    city: "",
    address: "",
    kind: "PRECIOUS",
  });

  async function save() {
    const saved = await form.submit("POST", API, sampleStoreSchema, input);
    if (saved === null) return;
    onClose();
    notices.show(t("added"));
    router.refresh();
  }

  return (
    <AdminDialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={t("add")}
      description={t("addText")}
      submitLabel={t("save")}
      busy={form.busy}
      formError={form.errors.form}
      onSubmit={() => void save()}
    >
      {(["name", "instagram", "whatsapp", "city", "address"] as const).map((key) => (
        <Field key={key} label={t(`fields.${key}`)} error={form.errors[key]}>
          {(props) => (
            <input
              {...props}
              type={key === "whatsapp" ? "tel" : "text"}
              value={input[key]}
              onChange={(e) => setInput((v) => ({ ...v, [key]: e.target.value }))}
              className={fieldClass}
            />
          )}
        </Field>
      ))}
      <Field label={t("fields.kind")} error={form.errors.kind}>
        {(props) => (
          <select
            {...props}
            value={input.kind}
            onChange={(e) => setInput((v) => ({ ...v, kind: e.target.value }))}
            className={fieldClass}
          >
            {SELLER_KINDS.map((k) => (
              <option key={k} value={k}>
                {t(`kinds.${k}`)}
              </option>
            ))}
          </select>
        )}
      </Field>
    </AdminDialog>
  );
}

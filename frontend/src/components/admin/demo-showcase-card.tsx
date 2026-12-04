"use client";

import { Store } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { notices } from "@/lib/notice";
import { AdminDialog, useAdminForm } from "./admin-dialog";

export type DemoShowcase = { stores: number; products: number };

const ENDPOINT = "/api/admin/demo-showcase";
const noBody = z.object({});

/**
 * Demo showcase (#320, owner's decision: variant 2): while the catalog has no real stores the
 * admin loads three invented stores marked "Nümunə mağaza (demo)", and removes all of them in
 * one step when real sellers come. Real API only; the sample data mode answers "unavailable".
 */
export function DemoShowcaseCard() {
  const t = useTranslations("Admin.demoShowcase");
  const form = useAdminForm();
  const [state, setState] = useState<DemoShowcase | null>(null);
  const [dialog, setDialog] = useState<"load" | "remove" | null>(null);

  useEffect(() => {
    let active = true;
    fetch(ENDPOINT, { cache: "no-store" })
      .then((res) => (res.ok ? (res.json() as Promise<DemoShowcase>) : null))
      .then((data) => active && setState(data))
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const loaded = (state?.stores ?? 0) > 0;

  return (
    <section
      aria-labelledby="demo-showcase"
      className="flex flex-col gap-3 rounded-lg border bg-card p-4"
    >
      <h2 id="demo-showcase" className="flex items-center gap-2 text-xl">
        <Store aria-hidden className="size-5 text-gold-text" />
        {t("title")}
      </h2>
      <p className="text-sm text-muted-foreground">{t("text")}</p>
      {state && (
        <p className="text-sm font-medium" aria-live="polite">
          {t("status", { stores: state.stores, products: state.products })}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          disabled={!state || loaded}
          onClick={() => {
            form.setErrors({});
            setDialog("load");
          }}
        >
          {t("load")}
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={!state || !loaded}
          onClick={() => {
            form.setErrors({});
            setDialog("remove");
          }}
        >
          {t("remove")}
        </Button>
      </div>
      <AdminDialog
        open={dialog !== null}
        onOpenChange={(open) => !open && setDialog(null)}
        title={dialog === "remove" ? t("removeTitle") : t("loadTitle")}
        description={dialog === "remove" ? t("removeText") : t("loadText")}
        submitLabel={dialog === "remove" ? t("remove") : t("load")}
        destructive={dialog === "remove"}
        busy={form.busy}
        formError={form.errors.form}
        onSubmit={async () => {
          const remove = dialog === "remove";
          const done = await form.submit<DemoShowcase, typeof noBody>(
            remove ? "DELETE" : "POST",
            ENDPOINT,
            noBody,
            {},
          );
          if (!done) return;
          setState(done);
          setDialog(null);
          notices.show(remove ? t("removed") : t("loaded"));
        }}
      />
    </section>
  );
}

"use client";

import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { AUDIT_FILTERS } from "@/lib/admin/filter";
import { bakuStamp } from "@/lib/baku-time";
import type { AuditEntry } from "@/types/admin";
import type { Page } from "@/types/api";
import { EmptyFiltered, ListToolbar } from "./list-toolbar";
import { ListPager, useServerFilter } from "./server-list";

type Filter = (typeof AUDIT_FILTERS)[number];

/** Read-only log of admin decisions, newest first. The backend writes it; nobody edits it. */
export function AuditList({
  data,
  initialQuery,
  initialStatus,
}: {
  /** The page the API found for the filters. */
  data: Page<AuditEntry>;
  initialQuery: string;
  initialStatus: Filter;
}) {
  const t = useTranslations("Admin");
  const filter = useServerFilter<Filter>(initialQuery, initialStatus, "ALL");
  const shown = data.content;

  const when = (r: AuditEntry) => bakuStamp(r.at);
  // Demo rows carry a message key, API rows an action code such as STORE_APPROVED.
  const action = (r: AuditEntry) => {
    const demo = `auditAction.${r.action}` as "auditAction.approve";
    const code = `auditCode.${r.action}` as "auditCode.STORE_APPROVED";
    return t.has(demo) ? t(demo) : t.has(code) ? t(code) : r.action;
  };

  const note = (r: AuditEntry) =>
    r.taxId
      ? t("audit.taxId", {
          from: r.taxId.from ?? t("audit.noTaxId"),
          to: r.taxId.to ?? t("audit.noTaxId"),
        })
      : r.reason;

  return (
    <div className="flex flex-col gap-4">
      <ListToolbar
        filter={filter}
        options={AUDIT_FILTERS.map((s) => ({ value: s, label: t(`auditTarget.${s}`) }))}
        labels={{ search: t("audit.search"), status: t("audit.targetLabel") }}
      />
      <p className="text-sm text-muted-foreground" aria-live="polite">
        {t("audit.count", { count: data.totalElements })}
      </p>

      {shown.length === 0 ? (
        <EmptyFiltered
          text={t("emptyFiltered")}
          clearLabel={t("clearFilters")}
          onClear={filter.clear}
        />
      ) : (
        <>
          <ol className="flex flex-col gap-3 md:hidden">
            {shown.map((r) => (
              <li key={r.id} className="flex flex-col gap-2 rounded-lg border p-4">
                <p className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline">{t(`auditTarget.${r.target}`)}</Badge>
                  <span className="font-medium">{action(r)}</span>
                </p>
                <p className="break-words">{r.targetName}</p>
                {note(r) && <p className="text-sm text-muted-foreground">{note(r)}</p>}
                <p className="text-xs break-all text-muted-foreground tabular-nums">
                  {when(r)}
                  {" · "}
                  {r.actor}
                </p>
              </li>
            ))}
          </ol>

          <div className="hidden overflow-x-auto rounded-lg border md:block">
            <table className="w-full text-sm">
              <thead className="bg-muted text-left">
                <tr>
                  <th scope="col" className="p-3 font-medium">
                    {t("audit.colTime")}
                  </th>
                  <th scope="col" className="p-3 font-medium">
                    {t("audit.colAction")}
                  </th>
                  <th scope="col" className="p-3 font-medium">
                    {t("audit.colTarget")}
                  </th>
                  <th scope="col" className="p-3 font-medium">
                    {t("note")}
                  </th>
                  <th scope="col" className="p-3 font-medium">
                    {t("audit.colActor")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.id} className="border-t align-top">
                    <td className="p-3 whitespace-nowrap tabular-nums">{when(r)}</td>
                    <th scope="row" className="p-3 text-left font-medium">
                      {action(r)}
                    </th>
                    <td className="p-3">
                      <div className="flex flex-col items-start gap-1">
                        <Badge variant="outline">{t(`auditTarget.${r.target}`)}</Badge>
                        <span>{r.targetName}</span>
                      </div>
                    </td>
                    <td className="p-3 text-muted-foreground">{note(r) ?? "-"}</td>
                    <td className="p-3 text-muted-foreground">{r.actor}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <ListPager path="/admin/audit" data={data} query={initialQuery} status={initialStatus} />
    </div>
  );
}

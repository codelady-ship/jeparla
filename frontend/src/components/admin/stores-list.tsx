"use client";

import { ExternalLink, MapPin } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { mapHref } from "@/lib/geo/map-link";
import { STORE_ACTIONS } from "@/lib/admin/decisions";
import { filterList, shortDate, STORE_FILTERS } from "@/lib/admin/filter";
import type { TaxIdCheck } from "@/lib/admin/tax-id-check";
import { notices } from "@/lib/notice";
import { isTaxId, TAX_REGISTER_URL } from "@/lib/seller/tax-id";
import {
  daysLeft,
  ENDING_SOON_DAYS,
  matchesPlan,
  PLAN_FILTERS,
  type PlanFilter,
} from "@/lib/store-plan";
import type { AdminStore, StoreStatus } from "@/types/admin";
import { cn } from "cn";
import { DecisionButtons } from "./decision-buttons";
import { LegalHoldButton } from "./legal-hold-button";
import { EmptyFiltered, FilterSelect, ListToolbar, syncParam, useListFilter } from "./list-toolbar";
import { PlanButton } from "./plan-button";
import { ResetLinkButton } from "./reset-link-button";
import { TaxIdCheckMark } from "./tax-id-check";

type Filter = (typeof STORE_FILTERS)[number];

const VARIANT: Record<StoreStatus, "default" | "gold" | "destructive" | "outline"> = {
  PENDING: "gold",
  APPROVED: "default",
  REJECTED: "outline",
  BLOCKED: "destructive",
};

/** Store applications: approve or reject new sellers, block and unblock live stores, plans (#397). */
export function StoresList({
  rows: initial,
  initialQuery,
  initialStatus,
  initialPlan,
  today,
}: {
  rows: AdminStore[];
  initialQuery: string;
  initialStatus: Filter;
  initialPlan: PlanFilter;
  /** Baku calendar day, from the server so both renders agree. */
  today: string;
}) {
  const t = useTranslations("Admin");
  const [rows, setRows] = useState(() =>
    // A changed VOEN nobody has confirmed comes first (#478); the rest keep their order.
    initial.toSorted((a, b) => Number(b.taxIdNeedsCheck ?? 0) - Number(a.taxIdNeedsCheck ?? 0)),
  );
  const checked = (id: number, check: TaxIdCheck) =>
    setRows((all) => all.map((r) => (r.id === id ? { ...r, ...check } : r)));
  const filter = useListFilter<Filter>(initialQuery, initialStatus, "ALL");
  const [plan, setPlanState] = useState(initialPlan);
  const setPlan = (next: PlanFilter) => {
    setPlanState(next);
    syncParam("plan", next === "ALL" ? "" : next);
  };
  const shown = filterList(
    rows.filter((r) => matchesPlan(r, plan, today)),
    filter.q,
    filter.status,
    (r) => `${r.name} ${r.city} ${r.owner} ${r.slug} ${r.taxId ?? ""}`,
  );

  const badge = (s: StoreStatus) => <Badge variant={VARIANT[s]}>{t(`storeStatus.${s}`)}</Badge>;

  function actions(row: AdminStore) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <DecisionButtons<StoreStatus>
          endpoint={`/api/admin/stores/${row.id}`}
          name={row.name}
          actions={STORE_ACTIONS[row.status]}
          onDone={({ status, note }) => {
            setRows((all) => all.map((r) => (r.id === row.id ? { ...r, status, note } : r)));
            notices.show(t("done", { name: row.name, status: t(`storeStatus.${status}`) }));
          }}
        />
        <PlanButton
          store={row}
          today={today}
          onChange={(period) =>
            setRows((all) => all.map((r) => (r.id === row.id ? { ...r, ...period } : r)))
          }
        />
        <LegalHoldButton
          storeId={row.id}
          name={row.name}
          heldAt={row.legalHoldAt ?? null}
          onChange={(legalHoldAt) =>
            setRows((all) => all.map((r) => (r.id === row.id ? { ...r, legalHoldAt } : r)))
          }
        />
        {row.ownerId != null && row.ownerEmailVerified === false && (
          <ResetLinkButton id={row.ownerId} name={row.name} phone={row.phone || null} />
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <ListToolbar
        filter={filter}
        options={STORE_FILTERS.map((s) => ({ value: s, label: t(`storeStatus.${s}`) }))}
        labels={{ search: t("stores.search"), status: t("statusLabel") }}
      >
        <FilterSelect
          label={t("plan.label")}
          value={plan}
          options={PLAN_FILTERS.map((p) => ({ value: p, label: t(`plan.filter.${p}`) }))}
          onChange={setPlan}
        />
      </ListToolbar>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-sm">
        <p className="text-muted-foreground" aria-live="polite">
          {t("stores.count", { count: shown.length })}
        </p>
        <a
          href={TAX_REGISTER_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-6 items-center gap-1 link-underline font-medium"
        >
          <ExternalLink aria-hidden className="size-3.5" />
          {t("stores.taxRegister")}
        </a>
      </div>

      {shown.length === 0 ? (
        <EmptyFiltered
          text={t("emptyFiltered")}
          clearLabel={t("clearFilters")}
          onClear={() => {
            filter.clear();
            setPlan("ALL");
          }}
        />
      ) : (
        <>
          <ul className="flex flex-col gap-3 md:hidden">
            {shown.map((row) => (
              <li key={row.id} className="flex flex-col gap-3 rounded-lg border bg-card p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 flex-col gap-1">
                    <p className="font-medium break-words">{row.name}</p>
                    <p className="text-sm text-muted-foreground">
                      {row.city}
                      {" · "}
                      {row.owner}
                    </p>
                    <p className="text-xs text-muted-foreground tabular-nums">
                      {t("stores.joined", { date: shortDate(row.submittedAt) })}
                    </p>
                    {row.passwordChangedAt && (
                      <p className="text-xs text-muted-foreground tabular-nums">
                        {t("stores.passwordChanged", { date: shortDate(row.passwordChangedAt) })}
                      </p>
                    )}
                    <MapCheck row={row} />
                    {row.videoSharing && (
                      <p className="text-xs text-muted-foreground">
                        {t("videoSharing.line", { answer: t(`videoSharing.${row.videoSharing}`) })}
                      </p>
                    )}
                    <div className="flex items-baseline gap-2 text-xs">
                      <span className="text-muted-foreground">{t("stores.colTaxId")}</span>
                      <TaxIdState row={row} onChecked={checked} />
                    </div>
                  </div>
                  {badge(row.status)}
                </div>
                <PlanState row={row} today={today} />
                {row.note && <Note label={t("note")} text={row.note} />}
                {actions(row)}
              </li>
            ))}
          </ul>

          <div className="hidden overflow-x-auto rounded-lg border md:block">
            <table className="w-full text-sm">
              <thead className="bg-muted text-left">
                <tr>
                  <th scope="col" className="p-3 font-medium">
                    {t("stores.colStore")}
                  </th>
                  <th scope="col" className="p-3 font-medium">
                    {t("stores.colOwner")}
                  </th>
                  <th scope="col" className="p-3 font-medium">
                    {t("stores.colJoined")}
                  </th>
                  <th scope="col" className="p-3 font-medium">
                    {t("stores.colPassword")}
                  </th>
                  <th scope="col" className="p-3 font-medium">
                    {t("stores.colTaxId")}
                  </th>
                  <th scope="col" className="p-3 font-medium">
                    {t("plan.label")}
                  </th>
                  <th scope="col" className="p-3 font-medium">
                    {t("colStatus")}
                  </th>
                  <th scope="col" className="p-3 font-medium">
                    {t("colActions")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {shown.map((row) => (
                  <tr key={row.id} className="border-t align-middle">
                    <th scope="row" className="p-3 text-left font-normal">
                      <div className="flex flex-col gap-1">
                        <span className="font-medium">{row.name}</span>
                        <span className="text-xs text-muted-foreground">
                          {row.productCount === null
                            ? row.city
                            : `${row.city} · ${t("stores.products", { count: row.productCount })}`}
                        </span>
                        <MapCheck row={row} />
                        {row.videoSharing && (
                          <p className="text-xs text-muted-foreground">
                            {t("videoSharing.line", {
                              answer: t(`videoSharing.${row.videoSharing}`),
                            })}
                          </p>
                        )}
                        {row.note && <Note label={t("note")} text={row.note} />}
                      </div>
                    </th>
                    <td className="p-3">
                      <div className="flex flex-col">
                        <span>{row.owner}</span>
                        <span className="text-xs text-muted-foreground tabular-nums">
                          {row.phone}
                        </span>
                      </div>
                    </td>
                    <td className="p-3 whitespace-nowrap tabular-nums">
                      {shortDate(row.submittedAt)}
                    </td>
                    <td className="p-3 whitespace-nowrap text-muted-foreground tabular-nums">
                      {row.passwordChangedAt ? shortDate(row.passwordChangedAt) : "—"}
                    </td>
                    <td className="p-3">
                      <TaxIdState row={row} onChecked={checked} />
                    </td>
                    <td className="p-3">
                      <PlanState row={row} today={today} />
                    </td>
                    <td className="p-3">{badge(row.status)}</td>
                    <td className="p-3">{actions(row)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

/** The VOEN, whether it can exist at all, and when the seller last changed it (#469). */
function TaxIdState({
  row,
  onChecked,
}: {
  row: AdminStore;
  onChecked: (id: number, check: TaxIdCheck) => void;
}) {
  const t = useTranslations("Admin.stores");
  return (
    <div className="flex flex-col items-start gap-1 text-xs">
      {row.taxId ? (
        <span className="text-sm tabular-nums">{row.taxId}</span>
      ) : (
        <span className="text-muted-foreground">{t("taxIdNone")}</span>
      )}
      {row.taxId && !isTaxId(row.taxId) && <Badge variant="destructive">{t("taxIdWrong")}</Badge>}
      {row.taxIdChangedAt && (
        <span
          className={cn(
            "tabular-nums",
            // An admin has looked at the new number (#479): only the date stays.
            row.taxIdNeedsCheck ? "font-medium text-gold-text" : "text-muted-foreground",
          )}
        >
          {t(row.taxIdNeedsCheck ? "taxIdChanged" : "taxIdChangedSeen", {
            date: shortDate(row.taxIdChangedAt),
          })}
        </span>
      )}
      {row.taxIdNeedsCheck && (
        <TaxIdCheckMark store={row} onDone={(check) => onChecked(row.id, check)} />
      )}
    </div>
  );
}

/** Plan, its last day, the days left in words, and the seller's open request. */
function PlanState({ row, today }: { row: AdminStore; today: string }) {
  const t = useTranslations("Admin.plan");
  const left = daysLeft(row.planEndsOn, today);
  return (
    <div className="flex flex-col items-start gap-1 text-xs">
      <Badge variant={row.plan === "PREMIUM" ? "gold" : "secondary"}>{t(`name.${row.plan}`)}</Badge>
      <span className="whitespace-nowrap text-muted-foreground tabular-nums">
        {t("until", { date: shortDate(row.planEndsOn) })}
      </span>
      <span
        className={cn(
          "whitespace-nowrap tabular-nums",
          left <= ENDING_SOON_DAYS ? "font-semibold" : "text-muted-foreground",
        )}
      >
        {left > 0
          ? t("daysLeft", { days: left })
          : left === 0
            ? t("endsToday")
            : t("endedAgo", { days: -left })}
      </span>
      {row.planRequestedAt && (
        <span className="font-medium text-gold-text">
          {t("requestedOn", { date: shortDate(row.planRequestedAt) })}
        </span>
      )}
    </div>
  );
}

/** The seller's address and map point (#116): the admin opens the point and compares it with the address. */
function MapCheck({ row }: { row: AdminStore }) {
  const t = useTranslations("Admin.stores");
  const href = mapHref(row.geo);
  return (
    <span className="flex flex-col text-xs">
      {row.address && <span className="text-muted-foreground">{row.address}</span>}
      {href ? (
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={t("mapCheck", { store: row.name })}
          className="flex items-center gap-1 self-start link-underline font-medium"
        >
          <MapPin aria-hidden className="size-3.5" />
          {t("mapCheckShort")}
          <span className="text-muted-foreground tabular-nums">
            ({row.geo?.lat}, {row.geo?.lng})
          </span>
        </a>
      ) : (
        <span className="text-muted-foreground">{t("noMap")}</span>
      )}
      <Branches row={row} />
    </span>
  );
}

/** The other addresses and the managers' names (#485): public texts the admin sees before approving the store. */
function Branches({ row }: { row: AdminStore }) {
  const t = useTranslations("Admin.stores");
  const branches = row.branches ?? [];
  return (
    <>
      {row.contactName && (
        <span className="text-muted-foreground">{t("manager", { name: row.contactName })}</span>
      )}
      {branches.length > 0 && (
        <details>
          <summary className="touch-target relative cursor-pointer font-medium">
            {t("branches", { count: branches.length })}
          </summary>
          <ul className="flex flex-col gap-2 py-1 text-muted-foreground">
            {branches.map((b, i) => (
              <li key={i} className="flex flex-col break-words">
                {b.name && <span className="text-foreground">{b.name}</span>}
                <span>{`${b.address}, ${b.city}`}</span>
                {b.contactName && <span>{t("manager", { name: b.contactName })}</span>}
                <span className="tabular-nums">{b.phone}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}

export function Note({ label, text }: { label: string; text: string }) {
  return (
    <p className="rounded-md bg-muted p-2 text-xs">
      <span className="font-semibold">{label}: </span>
      {text}
    </p>
  );
}

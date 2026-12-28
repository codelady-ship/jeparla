"use client";

import { Ban, RotateCcw, UserCog } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { REASON_MAX, REASON_MIN } from "@/lib/admin/decisions";
import { shortDate, USER_FILTERS } from "@/lib/admin/filter";
import { ROLES, roleSchema, userStatusSchema } from "@/lib/admin/settings";
import type { Role } from "@/lib/auth/session";
import { notices } from "@/lib/notice";
import type { AdminUser, UserStatus } from "@/types/admin";
import type { Page } from "@/types/api";
import { AdminDialog, Field, fieldClass, ReasonField, useAdminForm } from "./admin-dialog";
import { ResetLinkButton } from "./reset-link-button";
import { EmptyFiltered, ListToolbar } from "./list-toolbar";
import { ListPager, useServerFilter, useServerRows } from "./server-list";

type Filter = (typeof USER_FILTERS)[number];
type AssignableRole = (typeof ROLES)[number];

const VARIANT: Record<Role, "default" | "gold" | "outline"> = {
  ADMIN: "gold",
  MERCHANT: "default",
  USER: "outline",
};

/**
 * Accounts and roles. Role changes and blocks are confirmed and need a reason for the
 * audit log. A seller who signed up with a phone only gets a one-time reset link here.
 */
export function UsersList({
  data,
  initialQuery,
  initialStatus,
}: {
  /** The page the API found for the filters. */
  data: Page<AdminUser>;
  initialQuery: string;
  initialStatus: Filter;
}) {
  const t = useTranslations("Admin");
  const [rows, setRows] = useServerRows(data.content);
  const filter = useServerFilter<Filter>(initialQuery, initialStatus, "ALL");
  // A user whose role was just changed leaves the list of the old role.
  const shown = rows.filter((r) => initialStatus === "ALL" || r.role === initialStatus);

  const update = (id: number, patch: Partial<AdminUser>) =>
    setRows((all) => all.map((r) => (r.id === id ? { ...r, ...patch } : r)));

  const badges = (r: AdminUser) => (
    <div className="flex flex-wrap gap-1">
      <Badge variant={VARIANT[r.role]}>{t(`role.${r.role}`)}</Badge>
      {r.status === "BLOCKED" && <Badge variant="destructive">{t("users.blocked")}</Badge>}
    </div>
  );
  const contact = (r: AdminUser) => r.email ?? r.phone ?? "";
  const actions = (row: AdminUser) => (
    <div className="flex flex-wrap gap-2">
      <RoleButton user={row} onDone={(role) => update(row.id, { role })} />
      <StatusButton user={row} onDone={(status) => update(row.id, { status })} />
      {!row.email && row.phone && row.role !== "ADMIN" && row.status === "ACTIVE" && (
        <ResetLinkButton id={row.id} name={row.name} phone={row.phone ?? null} />
      )}
    </div>
  );

  return (
    <div className="flex flex-col gap-4">
      <ListToolbar
        filter={filter}
        options={USER_FILTERS.map((s) => ({
          value: s,
          label: s === "ALL" ? t("storeStatus.ALL") : t(`role.${s}`),
        }))}
        labels={{ search: t("users.search"), status: t("users.roleLabel") }}
      />
      <p className="text-sm text-muted-foreground" aria-live="polite">
        {t("users.count", { count: data.totalElements - (rows.length - shown.length) })}
      </p>

      {shown.length === 0 ? (
        <EmptyFiltered
          text={t("emptyFiltered")}
          clearLabel={t("clearFilters")}
          onClear={filter.clear}
        />
      ) : (
        <>
          <ul className="flex flex-col gap-3 md:hidden">
            {shown.map((row) => (
              <li key={row.id} className="flex flex-col gap-3 rounded-lg border bg-card p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 flex-col gap-1">
                    <p className="font-medium break-words">{row.name}</p>
                    <p className="text-sm break-all text-muted-foreground">{contact(row)}</p>
                    {row.storeName && <p className="text-sm">{row.storeName}</p>}
                    <p className="text-xs text-muted-foreground tabular-nums">
                      {t("users.since", { date: shortDate(row.createdAt) })}
                    </p>
                  </div>
                  {badges(row)}
                </div>
                {actions(row)}
              </li>
            ))}
          </ul>

          <div className="hidden overflow-x-auto rounded-lg border md:block">
            <table className="w-full text-sm">
              <thead className="bg-muted text-left">
                <tr>
                  <th scope="col" className="p-3 font-medium">
                    {t("users.colUser")}
                  </th>
                  <th scope="col" className="p-3 font-medium">
                    {t("users.colStore")}
                  </th>
                  <th scope="col" className="p-3 font-medium">
                    {t("users.colSince")}
                  </th>
                  <th scope="col" className="p-3 font-medium">
                    {t("users.roleLabel")}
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
                      <div className="flex flex-col">
                        <span className="font-medium">{row.name}</span>
                        <span className="text-xs break-all text-muted-foreground">
                          {contact(row)}
                        </span>
                      </div>
                    </th>
                    <td className="p-3">{row.storeName ?? "-"}</td>
                    <td className="p-3 whitespace-nowrap tabular-nums">
                      {shortDate(row.createdAt)}
                    </td>
                    <td className="p-3">{badges(row)}</td>
                    <td className="p-3">{actions(row)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <ListPager path="/admin/users" data={data} query={initialQuery} status={initialStatus} />
    </div>
  );
}

function RoleButton({ user, onDone }: { user: AdminUser; onDone: (role: Role) => void }) {
  const t = useTranslations("Admin");
  const [open, setOpen] = useState(false);
  // An admin can only be given another role: the list starts with the smallest one.
  const current: AssignableRole = user.role === "ADMIN" ? "USER" : user.role;
  const [role, setRole] = useState<AssignableRole>(current);
  const [reason, setReason] = useState("");
  const form = useAdminForm();

  async function save() {
    if (role === user.role) {
      form.setErrors({ role: "sameRole" });
      return;
    }
    const done = await form.submit<{ role: Role }, typeof roleSchema>(
      "PATCH",
      `/api/admin/users/${user.id}`,
      roleSchema,
      { role, reason },
    );
    if (!done) return;
    setOpen(false);
    onDone(done.role);
    notices.show(t("done", { name: user.name, status: t(`role.${done.role}`) }));
  }

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="lg"
        aria-label={t("actions.named", { action: t("users.change"), name: user.name })}
        onClick={() => {
          setRole(current);
          setReason("");
          form.setErrors({});
          setOpen(true);
        }}
      >
        <UserCog aria-hidden />
        {t("users.change")}
      </Button>
      <AdminDialog
        open={open}
        onOpenChange={setOpen}
        title={t("users.changeTitle", { name: user.name })}
        description={t("users.changeText")}
        submitLabel={t("users.change")}
        destructive={user.role === "ADMIN"}
        busy={form.busy}
        formError={form.errors.form}
        onSubmit={() => void save()}
      >
        <Field label={t("users.newRole")} error={form.errors.role}>
          {(props) => (
            <select
              {...props}
              value={role}
              onChange={(e) => setRole(e.target.value as AssignableRole)}
              className={fieldClass}
            >
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {t(`role.${r}`)}
                </option>
              ))}
            </select>
          )}
        </Field>
        <ReasonField
          label={t("reason.audit")}
          hint={t("reason.hint", { min: REASON_MIN, max: REASON_MAX })}
          value={reason}
          onChange={setReason}
          error={form.errors.reason}
          max={REASON_MAX}
        />
      </AdminDialog>
    </>
  );
}

/** Block (signs the account out and stops sign-in) or unblock, with a reason. */
function StatusButton({ user, onDone }: { user: AdminUser; onDone: (status: UserStatus) => void }) {
  const t = useTranslations("Admin");
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const form = useAdminForm();
  const blocking = user.status === "ACTIVE";
  const next: UserStatus = blocking ? "BLOCKED" : "ACTIVE";
  const label = blocking ? t("users.block") : t("users.unblock");

  async function save() {
    const done = await form.submit<{ status: UserStatus }, typeof userStatusSchema>(
      "PATCH",
      `/api/admin/users/${user.id}/status`,
      userStatusSchema,
      { status: next, reason },
    );
    if (!done) return;
    setOpen(false);
    onDone(done.status);
    notices.show(
      t("done", {
        name: user.name,
        status: done.status === "BLOCKED" ? t("users.blocked") : t("users.active"),
      }),
    );
  }

  return (
    <>
      <Button
        type="button"
        variant={blocking ? "destructive" : "outline"}
        size="lg"
        aria-label={t("actions.named", { action: label, name: user.name })}
        onClick={() => {
          setReason("");
          form.setErrors({});
          setOpen(true);
        }}
      >
        {blocking ? <Ban aria-hidden /> : <RotateCcw aria-hidden />}
        {label}
      </Button>
      <AdminDialog
        open={open}
        onOpenChange={setOpen}
        title={
          blocking
            ? t("users.blockTitle", { name: user.name })
            : t("users.unblockTitle", { name: user.name })
        }
        description={blocking ? t("users.blockText") : t("users.unblockText")}
        submitLabel={label}
        destructive={blocking}
        busy={form.busy}
        formError={form.errors.form}
        onSubmit={() => void save()}
      >
        <ReasonField
          label={t("reason.audit")}
          hint={t("reason.hint", { min: REASON_MIN, max: REASON_MAX })}
          value={reason}
          onChange={setReason}
          error={form.errors.reason}
          max={REASON_MAX}
        />
      </AdminDialog>
    </>
  );
}

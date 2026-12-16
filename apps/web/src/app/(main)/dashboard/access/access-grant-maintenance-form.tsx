"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { type DashboardLocale, dashboardMessages } from "@/lib/i18n/dashboard-locale";
import { useUnsavedDashboardNavigation } from "@/lib/hooks/use-unsaved-dashboard-navigation";
import type { ManageableScopedAccessGrant } from "@/server/auth/dashboard-data.mjs";

function csrfToken() {
  const entry = document.cookie.split(";").map((cookie) => cookie.trim()).find((cookie) => cookie.startsWith("blueprint-csrf="));
  if (!entry) return null;
  try { return decodeURIComponent(entry.slice("blueprint-csrf=".length)); } catch { return null; }
}

/** Plain names for the people, roles and places in the list, when the administrator's lists are available. */
export type GrantNames = { people: Record<string, string>; roles: Record<string, string>; places: Record<string, string> };

export function AccessGrantMaintenanceForm({ locale, issuedGrant, manageableGrants, initialCursor, grantListUnavailable, names }: {
  locale: DashboardLocale;
  issuedGrant: { grantId: string; recordVersion: number } | null;
  manageableGrants: ManageableScopedAccessGrant[];
  initialCursor: string | null;
  grantListUnavailable: boolean;
  names?: GrantNames;
}) {
  const copy = dashboardMessages[locale].accessAdministration;
  const draftKey = "access-grant:maintenance";
  const { hasUnsavedChanges, markDirty, clearDirty } = useUnsavedDashboardNavigation(copy.leaveMaintenanceConfirm);
  const [action, setAction] = useState<"narrow" | "revoke">("narrow");
  const [pending, setPending] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [message, setMessage] = useState("");
  const [recordVersion, setRecordVersion] = useState<number | null>(null);
  const [grantId, setGrantId] = useState(issuedGrant?.grantId ?? "");
  const [expectedRecordVersion, setExpectedRecordVersion] = useState(issuedGrant?.recordVersion ?? "");
  const [grants, setGrants] = useState(manageableGrants);
  const [nextCursor, setNextCursor] = useState(initialCursor);
  const [listUnavailable, setListUnavailable] = useState(grantListUnavailable);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshingList, setRefreshingList] = useState(false);
  const [draftDirty, setDraftDirty] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const fieldClass = "min-h-10 w-full rounded-md border bg-background px-3 py-2 text-sm";

  const refreshManagedGrants = useCallback(async (selectedGrantId: string): Promise<boolean> => {
    setRefreshingList(true);
    try {
      const response = await fetch("/api/access-grants/managed", {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
      });
      const result = await response.json();
      if (!response.ok || result.status !== "ready" || !Array.isArray(result.grants)) throw new Error("managed-grants-unavailable");
      const currentGrants = result.grants as ManageableScopedAccessGrant[];
      setGrants(currentGrants);
      setNextCursor(typeof result.nextCursor === "string" ? result.nextCursor : null);
      setListUnavailable(false);
      const selected = currentGrants.find((grant) => grant.grantId === selectedGrantId);
      if (selected) setExpectedRecordVersion(String(selected.recordVersion));
      else {
        setGrantId("");
        setExpectedRecordVersion("");
      }
      return true;
    } catch {
      setGrants([]);
      setNextCursor(null);
      setListUnavailable(true);
      setGrantId("");
      setExpectedRecordVersion("");
      return false;
    } finally {
      setRefreshingList(false);
    }
  }, []);

  useEffect(() => {
    if (!issuedGrant) return;
    setGrantId(issuedGrant.grantId);
    setExpectedRecordVersion(String(issuedGrant.recordVersion));
    void refreshManagedGrants(issuedGrant.grantId);
  }, [issuedGrant, refreshManagedGrants]);

  async function loadMore() {
    if (!nextCursor || loadingMore || refreshingList || pending || uncertain) return;
    setLoadingMore(true);
    try {
      const response = await fetch(`/api/access-grants/managed?after=${encodeURIComponent(nextCursor)}`, {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
      });
      const result = await response.json();
      if (response.ok && result.status === "ready" && Array.isArray(result.grants)) {
        setGrants((current) => [...current, ...result.grants]);
        setNextCursor(typeof result.nextCursor === "string" ? result.nextCursor : null);
        setListUnavailable(false);
      } else {
        setGrants([]);
        setNextCursor(null);
        setListUnavailable(true);
        setGrantId("");
        setExpectedRecordVersion("");
        setMessage(response.status === 401 ? copy.sessionExpired : copy.managedGrantsUnavailable);
      }
    } catch {
      setGrants([]);
      setNextCursor(null);
      setListUnavailable(true);
      setMessage(copy.managedGrantsUnavailable);
    } finally {
      setLoadingMore(false);
    }
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || uncertain) return;
    const form = new FormData(event.currentTarget);
    const csrf = csrfToken();
    if (!csrf) return setMessage(copy.csrfMissing);
    if (action === "revoke" && !window.confirm(copy.confirmRevoke)) return;
    const grantId = String(form.get("grant_id") ?? "").trim();
    const expectedRecordVersion = Number(form.get("expected_record_version"));
    const reason = String(form.get("reason") ?? "").trim();
    if (!Number.isSafeInteger(expectedRecordVersion) || expectedRecordVersion < 1 || !reason) return setMessage(copy.invalid);
    const payload: Record<string, unknown> = { expectedRecordVersion, reason };
    if (action === "narrow") {
      const permissionIds = String(form.get("permission_ids") ?? "").split(/[\n,]/).map((value) => value.trim()).filter(Boolean);
      const from = String(form.get("effective_from") ?? "");
      const until = String(form.get("effective_until") ?? "");
      if (!permissionIds.length || new Set(permissionIds).size !== permissionIds.length) return setMessage(copy.permissionsInvalid);
      if (!from || !until || !Number.isFinite(Date.parse(from)) || !Number.isFinite(Date.parse(until)) || Date.parse(from) >= Date.parse(until)) return setMessage(copy.datesInvalid);
      payload.permissionIds = permissionIds;
      payload.effectiveFrom = new Date(from).toISOString();
      payload.effectiveUntil = new Date(until).toISOString();
    }
    setPending(true);
    setMessage("");
    setRecordVersion(null);
    try {
      const response = await fetch(`/api/access-grants/${encodeURIComponent(grantId)}/${action}`, {
        method: action === "narrow" ? "PATCH" : "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
        body: JSON.stringify(payload),
      });
      const result = await response.json();
      if (response.ok && result.status === (action === "narrow" ? "narrowed" : "revoked") && Number.isSafeInteger(result.recordVersion)) {
        clearDirty(draftKey);
        setDraftDirty(false);
        setRecordVersion(result.recordVersion);
        setMessage(action === "narrow" ? copy.narrowed : copy.revoked);
        await refreshManagedGrants(grantId);
      } else if ([401, 403, 404].includes(response.status)) {
        setGrants([]);
        setNextCursor(null);
        setListUnavailable(true);
        setMessage(response.status === 401 ? copy.sessionExpired : copy.requestDenied);
      } else if (response.status === 409) {
        setMessage(copy.stale);
        await refreshManagedGrants(grantId);
      }
      else if (response.status === 422) setMessage(copy.invalid);
      else {
        setUncertain(true);
        setMessage(copy.outcomeUncertain);
      }
    } catch {
      setUncertain(true);
      setMessage(copy.outcomeUncertain);
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="grid gap-5">
      <section className="grid gap-3" aria-labelledby="managed-grants-title" aria-busy={refreshingList || loadingMore}>
        <div className="space-y-1">
          <h3 id="managed-grants-title" className="text-sm font-semibold">{copy.managedGrantsTitle}</h3>
          <p className="text-muted-foreground text-xs">{copy.managedGrantsDescription}</p>
        </div>
        {listUnavailable ? <p role="status" className="text-muted-foreground text-sm">{copy.managedGrantsUnavailable}</p> : null}
        {grants.length === 0 && !listUnavailable ? <p className="text-muted-foreground text-sm">{copy.noManagedGrants}</p> : null}
        {grants.map((grant) => (
          <div
            key={grant.grantId}
            id={`grant-${grant.grantId}`}
            className={`flex flex-col gap-3 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between ${grant.grantId === issuedGrant?.grantId ? "border-emerald-600/50 bg-emerald-50 ring-2 ring-emerald-600/30 dark:bg-emerald-950/40" : ""}`}
          >
            <div className="min-w-0 space-y-1 text-sm">
              <p className="font-medium">
                {names?.people[grant.targetAccountId] ? `${names.people[grant.targetAccountId]} · ` : ""}{names?.roles[grant.roleId] ?? grant.roleId}
              </p>
              {names?.people[grant.targetAccountId] ? null : <p className="break-all font-mono text-xs text-muted-foreground" dir="ltr">{grant.targetAccountId}</p>}
              {(() => {
                const placeId = grant.scope.companyId ?? grant.scope.contractId ?? grant.scope.tenderId ?? grant.scope.projectId;
                const placeName = names?.places[`${grant.scope.kind}:${placeId}`];
                return placeName
                  ? <p className="text-xs text-muted-foreground">{placeName}</p>
                  : <p className="break-all text-xs text-muted-foreground" dir="ltr">{copy.scopeKinds[grant.scope.kind]} · {placeId}</p>;
              })()}
              {names?.roles[grant.roleId] ? null : <p className="break-all text-xs text-muted-foreground" dir="ltr">{grant.permissionIds.join(", ")}</p>}
              <p className="text-xs text-muted-foreground">
                {copy.effectiveUntil}: {new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en", { dateStyle: "medium", timeStyle: "short" }).format(new Date(grant.effectiveUntil))}
              </p>
              <p className="text-xs text-muted-foreground">{copy.expectedRecordVersion}: {grant.recordVersion}</p>
            </div>
            <Button type="button" variant="outline" disabled={pending || uncertain || refreshingList || loadingMore} onClick={() => {
              if (uncertain) return;
              if (draftDirty && !window.confirm(copy.replaceMaintenanceDraftConfirm)) return;
              formRef.current?.reset();
              setAction("narrow");
              clearDirty(draftKey);
              setDraftDirty(false);
              setGrantId(grant.grantId);
              setExpectedRecordVersion(String(grant.recordVersion));
              setMessage("");
              setUncertain(false);
            }}>{copy.selectGrant}</Button>
          </div>
        ))}
        {nextCursor ? <Button type="button" variant="outline" onClick={loadMore} disabled={loadingMore || refreshingList || pending || uncertain}>{loadingMore ? copy.issuing : copy.loadMore}</Button> : null}
      </section>
      <form
        ref={formRef}
        onChange={() => {
          setDraftDirty(true);
          markDirty(draftKey);
        }}
        onSubmit={submit}
        className="grid gap-4"
      >
      {hasUnsavedChanges ? <p className="text-muted-foreground text-sm" role="status">{copy.unsavedMaintenanceStatus}</p> : null}
      <fieldset disabled={pending || uncertain || refreshingList} className="contents">
      <label className="grid gap-1.5 text-sm">{copy.maintenanceAction}
        <select className={fieldClass} value={action} onChange={(event) => setAction(event.target.value as "narrow" | "revoke")}>
          <option value="narrow">{copy.narrowAction}</option>
          <option value="revoke">{copy.revokeAction}</option>
        </select>
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="grid gap-1.5 text-sm">{copy.grantId}<input name="grant_id" value={grantId} onChange={(event) => setGrantId(event.target.value)} className={fieldClass} required dir="ltr" autoComplete="off" disabled={refreshingList} /></label>
        <label className="grid gap-1.5 text-sm">{copy.expectedRecordVersion}<input name="expected_record_version" type="number" min="1" step="1" value={expectedRecordVersion} onChange={(event) => setExpectedRecordVersion(event.target.value)} className={fieldClass} required dir="ltr" disabled={refreshingList} /></label>
      </div>
      {action === "narrow" ? (
        <>
          <label className="grid gap-1.5 text-sm">{copy.permissionIds}<textarea name="permission_ids" className={`${fieldClass} min-h-24`} required dir="ltr" /></label>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="grid gap-1.5 text-sm">{copy.effectiveFrom}<input name="effective_from" type="datetime-local" className={fieldClass} required /></label>
            <label className="grid gap-1.5 text-sm">{copy.effectiveUntil}<input name="effective_until" type="datetime-local" className={fieldClass} required /></label>
          </div>
        </>
      ) : null}
      <label className="grid gap-1.5 text-sm">{copy.reason}<textarea name="reason" className={`${fieldClass} min-h-20`} required maxLength={1000} /></label>
      </fieldset>
      {message ? <div className="space-y-1" role={recordVersion ? "status" : "alert"} aria-live="polite"><p className="text-sm">{message}</p>{recordVersion ? <p className="text-muted-foreground text-xs">{copy.newRecordVersion}: {recordVersion}</p> : null}</div> : null}
      <Button type="submit" variant={action === "revoke" ? "destructive" : "default"} disabled={pending || uncertain || refreshingList}>
        {pending ? copy.issuing : action === "narrow" ? copy.narrowAction : copy.revokeAction}
      </Button>
      </form>
    </div>
  );
}

"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { type DashboardLocale, dashboardMessages } from "@/lib/i18n/dashboard-locale";
import { useUnsavedDashboardNavigation } from "@/lib/hooks/use-unsaved-dashboard-navigation";

type ScopeKind = "company" | "project" | "tender" | "contract";

function csrfToken() {
  const entry = document.cookie.split(";").map((cookie) => cookie.trim()).find((cookie) => cookie.startsWith("blueprint-csrf="));
  if (!entry) return null;
  try { return decodeURIComponent(entry.slice("blueprint-csrf=".length)); } catch { return null; }
}

function localDateTimeNow() {
  const date = new Date(Date.now() - new Date().getTimezoneOffset() * 60_000);
  return date.toISOString().slice(0, 16);
}

export function AccessGrantForm({ locale, onGrantIssued }: {
  locale: DashboardLocale;
  onGrantIssued?: (grant: { grantId: string; recordVersion: number }) => void;
}) {
  const copy = dashboardMessages[locale].accessAdministration;
  const draftKey = "access-grant:issue";
  const { hasUnsavedChanges, markDirty, clearDirty } = useUnsavedDashboardNavigation(copy.leaveUnsavedConfirm);
  const [scopeKind, setScopeKind] = useState<ScopeKind>("project");
  const [effectiveFrom, setEffectiveFrom] = useState(localDateTimeNow);
  const [pending, setPending] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [message, setMessage] = useState("");
  const [grantId, setGrantId] = useState<string | null>(null);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || uncertain) return;
    const form = new FormData(event.currentTarget);
    const csrf = csrfToken();
    if (!csrf) return setMessage(copy.csrfMissing);
    const permissionIds = String(form.get("permission_ids") ?? "").split(/[\n,]/).map((value) => value.trim()).filter(Boolean);
    const from = String(form.get("effective_from") ?? "");
    const until = String(form.get("effective_until") ?? "");
    const reason = String(form.get("reason") ?? "").trim();
    let context: Record<string, unknown>;
    let restrictions: Record<string, unknown>;
    try {
      context = JSON.parse(String(form.get("context") || "{}"));
      restrictions = JSON.parse(String(form.get("restrictions") || "{}"));
      if (!context || Array.isArray(context) || typeof context !== "object" || !restrictions || Array.isArray(restrictions) || typeof restrictions !== "object") throw new Error();
    } catch {
      return setMessage(copy.jsonInvalid);
    }
    if (permissionIds.length === 0 || new Set(permissionIds).size !== permissionIds.length) return setMessage(copy.permissionsInvalid);
    if (!from || !until || !Number.isFinite(Date.parse(from)) || !Number.isFinite(Date.parse(until)) || Date.parse(from) >= Date.parse(until)) return setMessage(copy.datesInvalid);

    const scope: Record<string, string> = { kind: scopeKind };
    if (scopeKind === "company") scope.companyId = String(form.get("company_id") ?? "").trim();
    else scope.projectId = String(form.get("project_id") ?? "").trim();
    if (scopeKind === "tender") scope.tenderId = String(form.get("tender_id") ?? "").trim();
    if (scopeKind === "contract") scope.contractId = String(form.get("contract_id") ?? "").trim();
    const payload = {
      targetAccountId: String(form.get("target_account_id") ?? "").trim(),
      roleId: String(form.get("role_id") ?? "").trim(),
      permissionIds,
      scope,
      effectiveFrom: new Date(from).toISOString(),
      effectiveUntil: new Date(until).toISOString(),
      context,
      restrictions,
      reason,
    };
    setPending(true);
    setMessage("");
    setGrantId(null);
    try {
      const response = await fetch("/api/access-grants", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf, "Idempotency-Key": crypto.randomUUID() },
        body: JSON.stringify(payload),
      });
      const result = await response.json();
      if (response.status === 201 && result.status === "issued" && typeof result.grantId === "string" && Number.isSafeInteger(result.recordVersion)) {
        clearDirty(draftKey);
        setGrantId(result.grantId);
        onGrantIssued?.({ grantId: result.grantId, recordVersion: result.recordVersion });
        setMessage(copy.issued);
      } else if (response.status === 401) setMessage(copy.sessionExpired);
      else if (response.status === 404 || response.status === 403) setMessage(copy.requestDenied);
      else if (response.status === 409) setMessage(copy.conflict);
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

  const fieldClass = "min-h-10 w-full rounded-md border bg-background px-3 py-2 text-sm";
  return (
    <form onChange={() => markDirty(draftKey)} onSubmit={submit} className="grid gap-5" aria-describedby="access-grant-guidance">
      <p id="access-grant-guidance" className="text-muted-foreground text-sm">{copy.serverAuthority}</p>
      {hasUnsavedChanges ? <p className="text-muted-foreground text-sm" role="status">{copy.unsavedStatus}</p> : null}
      <fieldset disabled={pending || uncertain} className="contents">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="grid gap-1.5 text-sm">{copy.targetAccount}<input name="target_account_id" className={fieldClass} required dir="ltr" autoComplete="off" /></label>
        <label className="grid gap-1.5 text-sm">{copy.roleId}<input name="role_id" className={fieldClass} required dir="ltr" autoComplete="off" /></label>
      </div>
      <label className="grid gap-1.5 text-sm">{copy.scopeKind}
        <select className={fieldClass} value={scopeKind} onChange={(event) => setScopeKind(event.target.value as ScopeKind)}>
          <option value="company">{copy.scopeKinds.company}</option>
          <option value="project">{copy.scopeKinds.project}</option>
          <option value="tender">{copy.scopeKinds.tender}</option>
          <option value="contract">{copy.scopeKinds.contract}</option>
        </select>
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        {scopeKind === "company" ? <label className="grid gap-1.5 text-sm">{copy.companyId}<input name="company_id" className={fieldClass} required dir="ltr" autoComplete="off" /></label> : <label className="grid gap-1.5 text-sm">{copy.projectId}<input name="project_id" className={fieldClass} required dir="ltr" autoComplete="off" /></label>}
        {scopeKind === "tender" ? <label className="grid gap-1.5 text-sm">{copy.tenderId}<input name="tender_id" className={fieldClass} required dir="ltr" autoComplete="off" /></label> : null}
        {scopeKind === "contract" ? <label className="grid gap-1.5 text-sm">{copy.contractId}<input name="contract_id" className={fieldClass} required dir="ltr" autoComplete="off" /></label> : null}
      </div>
      <label className="grid gap-1.5 text-sm">{copy.permissionIds}<textarea name="permission_ids" className={`${fieldClass} min-h-24`} required dir="ltr" placeholder="project.read" /></label>
      <p className="-mt-3 text-muted-foreground text-xs">{copy.permissionHelp}</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="grid gap-1.5 text-sm">{copy.effectiveFrom}<input name="effective_from" type="datetime-local" className={fieldClass} required value={effectiveFrom} onChange={(event) => setEffectiveFrom(event.target.value)} /></label>
        <label className="grid gap-1.5 text-sm">{copy.effectiveUntil}<input name="effective_until" type="datetime-local" className={fieldClass} required /></label>
      </div>
      <details className="rounded-md border p-4">
        <summary className="cursor-pointer text-sm font-medium">{copy.advanced}</summary>
        <div className="mt-4 grid gap-4">
          <label className="grid gap-1.5 text-sm">{copy.context}<textarea name="context" className={`${fieldClass} min-h-20 font-mono text-xs`} dir="ltr" defaultValue="{}" /></label>
          <label className="grid gap-1.5 text-sm">{copy.restrictions}<textarea name="restrictions" className={`${fieldClass} min-h-20 font-mono text-xs`} dir="ltr" defaultValue="{}" /></label>
        </div>
      </details>
      <label className="grid gap-1.5 text-sm">{copy.reason}<textarea name="reason" className={`${fieldClass} min-h-20`} required maxLength={1000} /></label>
      </fieldset>
      {message ? <div className="space-y-1" role={grantId ? "status" : "alert"} aria-live="polite"><p className="text-sm">{message}</p>{grantId ? <p className="font-mono text-xs break-all" dir="ltr">{grantId}</p> : null}</div> : null}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending || uncertain}>{pending ? copy.issuing : copy.issue}</Button>
        {uncertain ? <span className="text-muted-foreground text-xs">{copy.outcomeUncertain}</span> : null}
      </div>
    </form>
  );
}

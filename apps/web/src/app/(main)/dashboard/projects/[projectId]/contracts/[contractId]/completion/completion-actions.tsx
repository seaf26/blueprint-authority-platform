"use client";

import { type ChangeEvent, type FormEvent, useRef, useState } from "react";
import { useRouter } from "next/navigation";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useUnsavedDashboardNavigation } from "@/lib/hooks/use-unsaved-dashboard-navigation";
import type { ContractCompletionWorkspace } from "@/server/auth/dashboard-data.mjs";

import { completionCopy } from "./completion-copy";

type Locale = "en" | "ar";
type Action = "configure" | "issue" | "countersign" | "report" | "correct" | "close";
type Props = { contractId: string; locale: Locale; workspace: ContractCompletionWorkspace };

function csrfToken(): string | null {
  if (typeof document === "undefined") return null;
  return document.cookie.match(/(?:^|;\s*)blueprint-csrf=([^;]+)/)?.[1] ?? null;
}

function uuidList(value: FormDataEntryValue | null): string[] {
  return typeof value === "string" ? value.split(",").map((part) => part.trim()).filter(Boolean) : [];
}

function formDiffersFromDefaults(form: HTMLFormElement): boolean {
  for (const control of Array.from(form.elements)) {
    if (control instanceof HTMLInputElement) {
      if (control.value !== control.defaultValue || control.checked !== control.defaultChecked) return true;
    } else if (control instanceof HTMLTextAreaElement) {
      if (control.value !== control.defaultValue) return true;
    } else if (control instanceof HTMLSelectElement) {
      const defaultValue = Array.from(control.options).find((option) => option.defaultSelected)?.value ?? control.options[0]?.value ?? "";
      if (control.value !== defaultValue) return true;
    }
  }
  return false;
}

export function CompletionActions({ contractId, locale, workspace }: Props) {
  const copy = completionCopy[locale];
  const router = useRouter();
  const { hasUnsavedChanges, markDirty, clearDirty } = useUnsavedDashboardNavigation(copy.leaveUnsavedConfirm);
  const commandIds = useRef(new Map<string, string>());
  const [working, setWorking] = useState(false);
  const [message, setMessage] = useState("");
  const openDefects = workspace.defects.filter((defect) => defect.status === "open");
  const correctableDefects = workspace.defects.filter((defect) => defect.can_record_correction);
  const trackFormDraft = (event: ChangeEvent<HTMLFormElement>, key: string) => {
    if (formDiffersFromDefaults(event.currentTarget)) markDirty(key);
    else clearDirty(key);
  };

  async function submit(action: Action, body: Record<string, unknown>, resourceId?: string) {
    const csrf = csrfToken();
    if (!csrf) { setMessage(copy.actionFailed); return; }
    const fingerprint = JSON.stringify([action, resourceId ?? null, body]);
    const commandId = commandIds.current.get(fingerprint) ?? crypto.randomUUID();
    commandIds.current.set(fingerprint, commandId);
    setWorking(true);
    setMessage("");
    try {
      const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/completion`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
        body: JSON.stringify({ action, commandId, ...(resourceId ? { resourceId } : {}), body }),
      });
      const result = await response.json();
      if (!response.ok || (result?.status !== "created" && result?.status !== "replayed")) {
        setMessage(response.status === 409 ? copy.versionConflict : response.status === 403 ? copy.actionDenied : copy.actionFailed);
        if (response.status >= 400 && response.status < 500) commandIds.current.delete(fingerprint);
        return;
      }
      commandIds.current.delete(fingerprint);
      if (action !== "countersign") clearDirty(action === "correct" ? "correct:form" : `${action}:${resourceId ?? "contract"}`);
      setMessage(copy.actionSaved);
      router.refresh();
    } catch {
      setMessage(copy.actionFailed);
    } finally {
      setWorking(false);
    }
  }

  function configure(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const duration = String(data.get("duration") ?? "").trim();
    const role = String(data.get("role") ?? "").trim();
    void submit("configure", {
      expected_configuration_record_version: workspace.configuration?.record_version ?? 0,
      defects_liability_duration_days: duration === "" ? null : Number(duration),
      defect_closure_authority_role_id: role || null,
    });
  }

  function issue(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    void submit("issue", {
      expected_contract_record_version: workspace.versions.contract_record_version,
      effective_date: String(data.get("effective_date") ?? ""),
      outstanding_items: String(data.get("outstanding") ?? "").split("\n").map((item) => item.trim()).filter(Boolean),
      evidence_file_version_ids: uuidList(data.get("evidence")),
    });
  }

  function report(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!workspace.certificate) return;
    const data = new FormData(event.currentTarget);
    void submit("report", {
      certificate_id: workspace.certificate.certificate_id,
      certificate_version: workspace.certificate.certificate_version,
      description: String(data.get("description") ?? ""),
      responsible_party_reference: String(data.get("party") ?? ""),
      evidence_file_version_ids: uuidList(data.get("evidence")),
    });
  }

  function correction(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const defectId = String(data.get("defect") ?? "");
    void submit("correct", { correction: String(data.get("correction") ?? ""), evidence_file_version_ids: uuidList(data.get("evidence")) }, defectId);
  }

  function closure(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const defectId = String(data.get("defect_id") ?? "");
    void submit("close", { decision: String(data.get("decision") ?? ""), reason: String(data.get("reason") ?? "") }, defectId);
  }

  const field = (label: string, name: string, type = "text", defaultValue?: string) => <div className="space-y-2"><Label htmlFor={name}>{label}</Label><Input id={name} name={name} type={type} defaultValue={defaultValue} disabled={working} /></div>;
  const evidenceField = (name = "evidence") => field(copy.evidenceIdsInput, name);
  const defectSelect = (name: string, defects: typeof openDefects = openDefects) => <div className="space-y-2"><Label htmlFor={name}>{copy.defectsTitle}</Label><select id={name} name="defect" required className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" disabled={working}>{defects.map((defect) => <option key={defect.defect_id} value={defect.defect_id}>{defect.description.slice(0, 100)}</option>)}</select></div>;

  return <Card><CardHeader><CardTitle>{copy.actionsTitle}</CardTitle></CardHeader><CardContent className="space-y-6">
    {hasUnsavedChanges ? <p className="text-muted-foreground text-sm" role="status">{copy.unsavedStatus}</p> : null}
    {message ? <Alert aria-live="polite"><AlertDescription>{message}</AlertDescription></Alert> : null}
    {workspace.capabilities.can_configure ? <form className="space-y-3 rounded-md border p-4" onChange={(event) => trackFormDraft(event, "configure:contract")} onSubmit={configure}>
      <h3 className="font-medium">{copy.configure}</h3>
      {field(copy.durationLabel, "duration", "number", workspace.configuration?.defects_liability_duration_days?.toString())}
      {field(`${copy.closureRoleLabel} (${copy.clearValue})`, "role", "text", workspace.configuration?.defect_closure_authority_role_id ?? "")}
      <Button disabled={working} type="submit">{working ? copy.working : copy.configure}</Button>
    </form> : null}
    {workspace.capabilities.can_issue_certificate ? <form className="space-y-3 rounded-md border p-4" onChange={(event) => trackFormDraft(event, "issue:contract")} onSubmit={issue}>
      <h3 className="font-medium">{copy.issueAction}</h3>
      {field(copy.effectiveDateInput, "effective_date", "date")}
      <div className="space-y-2"><Label htmlFor="outstanding">{copy.outstandingInput}</Label><Textarea id="outstanding" name="outstanding" disabled={working} /></div>
      {evidenceField()}
      <Button disabled={working} type="submit">{working ? copy.working : copy.issueAction}</Button>
    </form> : null}
    {workspace.capabilities.can_countersign && workspace.certificate && !workspace.certificate.owner_ceo_approval ? <form className="space-y-3 rounded-md border p-4" onSubmit={(event) => { event.preventDefault(); void submit("countersign", { certificate_version: workspace.certificate!.certificate_version }, workspace.certificate!.certificate_id); }}>
      <h3 className="font-medium">{copy.countersignAction} <bdi dir="ltr">v{workspace.certificate.certificate_version}</bdi></h3>
      <Button disabled={working} type="submit">{working ? copy.working : copy.countersignAction}</Button>
    </form> : null}
    {workspace.capabilities.can_report_defect && workspace.certificate?.effective ? <form className="space-y-3 rounded-md border p-4" onChange={(event) => trackFormDraft(event, "report:contract")} onSubmit={report}>
      <h3 className="font-medium">{copy.reportAction}</h3>
      <div className="space-y-2"><Label htmlFor="description">{copy.descriptionInput}</Label><Textarea id="description" name="description" required disabled={working} /></div>
      {field(copy.responsiblePartyInput, "party")}{evidenceField()}
      <Button disabled={working} type="submit">{working ? copy.working : copy.reportAction}</Button>
    </form> : null}
    {workspace.capabilities.can_record_correction ? correctableDefects.length > 0 ? <form className="space-y-3 rounded-md border p-4" onChange={(event) => trackFormDraft(event, "correct:form")} onSubmit={correction}>
      <h3 className="font-medium">{copy.saveCorrection}</h3>{defectSelect("correction-defect", correctableDefects)}
      <div className="space-y-2"><Label htmlFor="correction">{copy.correctionInput}</Label><Textarea id="correction" name="correction" required disabled={working} /></div>
      {evidenceField("correction-evidence")}<Button disabled={working} type="submit">{working ? copy.working : copy.saveCorrection}</Button>
    </form> : <p className="text-muted-foreground text-sm" role="status">{copy.noEligibleCorrectionDefects}</p> : null}
    {workspace.capabilities.can_decide_closure ? openDefects.map((defect) => <form className="space-y-3 rounded-md border p-4" key={defect.defect_id} onChange={(event) => trackFormDraft(event, `close:${defect.defect_id}`)} onSubmit={closure}>
      <h3 className="font-medium">{copy.decide}: <bdi dir="auto">{defect.description}</bdi></h3>
      <input type="hidden" name="defect_id" value={defect.defect_id} />
      <div className="space-y-2"><Label htmlFor={`decision-${defect.defect_id}`}>{copy.decisionInput}</Label><select id={`decision-${defect.defect_id}`} name="decision" className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" disabled={working}><option value="reject">{copy.reject}</option>{defect.corrections.length > 0 ? <option value="accept">{copy.accept}</option> : null}</select></div>
      <div className="space-y-2"><Label htmlFor={`reason-${defect.defect_id}`}>{copy.reasonInput}</Label><Textarea id={`reason-${defect.defect_id}`} name="reason" required disabled={working} /></div>
      <Button disabled={working} type="submit">{working ? copy.working : copy.decide}</Button>
    </form>) : null}
  </CardContent></Card>;
}

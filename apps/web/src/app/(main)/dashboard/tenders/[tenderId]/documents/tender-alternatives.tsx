"use client";

import { ShortRef } from "@/components/short-ref";
import { useCallback, useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useUnsavedDashboardNavigation } from "@/lib/hooks/use-unsaved-dashboard-navigation";
import { dashboardMessages, type DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { formatProjectDateTime } from "@/lib/i18n/project-date";
import type { TenderAlternative, TenderAlternativeList } from "@/server/auth/dashboard-data.mjs";

import { TenderPrivateFilePreview } from "./private-file-preview";

import { FileDropInput } from "@/components/file-drop-input";
type Copy = (typeof dashboardMessages)[DashboardLocale]["tenderAlternatives"];
type Props = {
  tenderId: string; bidId: string; bidVersion: number; locale: DashboardLocale; timeZone: string;
  mode: "contractor" | "review"; alternativesAllowed?: boolean; configurationVersion?: number;
};

function csrfToken() {
  const value = document.cookie.split(";").map((item) => item.trim()).find((item) => item.startsWith("blueprint-csrf="));
  if (!value) return null;
  try { return decodeURIComponent(value.slice("blueprint-csrf=".length)); } catch { return null; }
}

export function TenderAlternatives({ tenderId, bidId, bidVersion, locale, timeZone, mode, alternativesAllowed = false,
  configurationVersion }: Props) {
  const copy = dashboardMessages[locale].tenderAlternatives;
  const { hasUnsavedChanges, markDirty, clearDirty } = useUnsavedDashboardNavigation(copy.leaveUnsavedConfirm);
  const [list, setList] = useState<TenderAlternativeList | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [title, setTitle] = useState("");
  const [rationale, setRationale] = useState("");
  const [reasonById, setReasonById] = useState<Record<string, string>>({});
  const [finalReasonById, setFinalReasonById] = useState<Record<string, string>>({});
  const [decisionById, setDecisionById] = useState<Record<string, string>>({});
  const [finalDecisionById, setFinalDecisionById] = useState<Record<string, "admissible" | "not_admissible">>({});
  const [message, setMessage] = useState("");
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [fileNonce, setFileNonce] = useState(0);
  const command = useRef<{ key: string; id: string } | null>(null);
  const fileCommandIds = useRef(new WeakMap<File, string>());
  const createDraftKey = "tender-alternative:create";
  const assessmentDraftKey = (alternativeId: string) => `tender-alternative:assessment:${alternativeId}`;
  const finalDecisionDraftKey = (alternativeId: string) => `tender-alternative:final-decision:${alternativeId}`;
  const base = `/api/tenders/${encodeURIComponent(tenderId)}/bids/${encodeURIComponent(bidId)}/alternatives`;

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch(base, { method: "GET", credentials: "same-origin", cache: "no-store" });
      const result = await response.json();
      if (response.ok && result?.status === "ready" && result.list?.tenderId === tenderId && result.list?.bidId === bidId) {
        setList(result.list); setMessage("");
      } else {
        setList(null);
        setMessage(response.status === 403 ? copy.denied : response.status === 404 ? copy.unavailable : copy.loadFailed);
      }
    } catch { setList(null); setMessage(copy.loadFailed); }
    finally { setLoading(false); }
  }, [base, bidId, copy.denied, copy.loadFailed, copy.unavailable, tenderId]);

  useEffect(() => { void refresh(); }, [refresh]);

  async function mutate(path: string, payload?: Record<string, unknown>, file?: File) {
    const csrf = csrfToken();
    if (!csrf) { setMessage(copy.refreshSession); return false; }
    let fileKey = "";
    if (file) {
      fileKey = fileCommandIds.current.get(file) ?? crypto.randomUUID();
      fileCommandIds.current.set(file, fileKey);
    }
    const fingerprint = `${path}:${payload ? JSON.stringify(payload) : fileKey}`;
    if (command.current?.key !== fingerprint) command.current = { key: fingerprint, id: crypto.randomUUID() };
    setBusy(true);
    try {
      const headers: Record<string, string> = { "X-CSRF-Token": csrf, "Idempotency-Key": command.current.id };
      let body: BodyInit | undefined;
      if (file) { const form = new FormData(); form.set("file", file); body = form; }
      else { headers["Content-Type"] = "application/json"; body = JSON.stringify(payload ?? {}); }
      const response = await fetch(`${base}${path}`, { method: "POST", credentials: "same-origin", headers, body });
      const result = await response.json().catch(() => null);
      if (!response.ok || result?.status !== "recorded") {
        command.current = response.status === 409 ? null : command.current;
        setMessage(response.status === 403 ? copy.denied : response.status === 409 ? copy.conflict : response.status === 422 ? copy.invalid : copy.actionFailed);
        return false;
      }
      command.current = null;
      setMessage(copy.actionSaved);
      await refresh();
      return true;
    } catch { setMessage(copy.actionFailed); return false; }
    finally { setBusy(false); }
  }

  async function create() {
    if (!title.trim() || !rationale.trim() || !list) { setMessage(copy.completeFields); return; }
    const saved = await mutate("", { title: title.trim(), rationale: rationale.trim(), expected_package_version: list.packageVersion, expected_bid_version: list.bidVersion });
    if (saved) { clearDirty(createDraftKey); setTitle(""); setRationale(""); }
  }

  function evidencePath(item: TenderAlternative, fileVersionId: string) {
    return `${base}/${encodeURIComponent(item.alternativeId)}/evidence/${encodeURIComponent(fileVersionId)}/content`;
  }

  function renderAlternative(item: TenderAlternative) {
    const versionedPayload = { expected_alternative_version: item.businessVersion };
    const reason = reasonById[item.alternativeId] ?? "";
    const finalReason = finalReasonById[item.alternativeId] ?? "";
    const reviewDecision = decisionById[item.alternativeId] ?? "compliant";
    const finalDecision = finalDecisionById[item.alternativeId] ?? "admissible";
    const statusLabels: Record<TenderAlternative["status"], string> = {
      draft: copy.statusDraft,
      submitted: copy.statusSubmitted,
      review_requested: copy.statusReviewRequested,
      decided: copy.statusDecided,
    };
    const roleLabels: Record<string, string> = {
      "owner-technical-evaluator": copy.technicalEvaluatorRole,
      "owner-tender-committee-chair": copy.committeeChairRole,
      "owner-tender-committee-member": copy.committeeMemberRole,
      "design-project-director": copy.projectDirectorRole,
    };
    return <Card key={item.alternativeId}>
      <CardHeader>
        <CardTitle className="text-base" dir="auto">{item.title}</CardTitle>
        <CardDescription>{statusLabels[item.status]} · {copy.versions.replace("{alternative}", String(item.businessVersion)).replace("{package}", String(item.packageVersion)).replace("{bid}", String(item.bidVersion))}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm" dir="auto">{item.rationale}</p>
        <div className="text-xs text-muted-foreground">{copy.versions.replace("{package}", String(item.packageVersion)).replace("{bid}", String(item.bidVersion)).replace("{alternative}", String(item.businessVersion))}</div>
        <div className="space-y-2"><h3 className="text-sm font-medium">{copy.evidence}</h3>
          {item.evidence.length === 0 ? <p className="text-sm text-muted-foreground">{copy.noEvidence}</p> : item.evidence.map((file, index) => <div key={file.fileVersionId} className="rounded-md border p-3">
            <TenderPrivateFilePreview heading={<span className="text-xs"><ShortRef id={file.fileVersionId} /></span>} copy={copy.preview} fileLabel={`${copy.evidence} ${index + 1}`} fileUrl={evidencePath(item, file.fileVersionId)} locale={locale} />
          </div>)}
        </div>
        {mode === "contractor" && item.status === "draft" ? <div className="flex flex-wrap items-end gap-3">
          <Label className="grid gap-1 text-sm">{copy.addEvidence}<FileDropInput key={`${item.alternativeId}-${fileNonce}`} type="file" accept="application/pdf,image/*" disabled={busy} onChange={(event) => { const file = event.target.files?.[0]; if (file) void mutate(`/${encodeURIComponent(item.alternativeId)}/evidence`, undefined, file).then((saved) => { if (saved) setFileNonce((n) => n + 1); }); }} /></Label>
          <Button disabled={busy || item.evidence.length === 0} onClick={() => void mutate(`/${encodeURIComponent(item.alternativeId)}/commands:submit`, versionedPayload)}>{copy.submit}</Button>
          {deletingId === item.alternativeId ? <>
            <Button variant="destructive" disabled={busy} onClick={() => void mutate(`/${encodeURIComponent(item.alternativeId)}/commands:delete`, versionedPayload).then(() => setDeletingId(null))}>{copy.confirmDelete}</Button>
            <Button variant="outline" disabled={busy} onClick={() => setDeletingId(null)}>{copy.keepDraft}</Button>
          </> : <Button variant="outline" disabled={busy} onClick={() => setDeletingId(item.alternativeId)}>{copy.deleteDraft}</Button>}
        </div> : null}
        {item.referral ? <p className="text-sm">{copy.referred} · {copy.configurationVersion} <bdi dir="ltr">{item.referral.configurationVersion}</bdi> · {formatProjectDateTime(item.referral.requestedAt, locale, timeZone)}</p> : null}
        {mode === "review" && item.permissions.canRefer && configurationVersion ? <Button variant="outline" disabled={busy} onClick={() => void mutate(`/${encodeURIComponent(item.alternativeId)}/commands:request-committee-review`, { ...versionedPayload, expected_configuration_version: configurationVersion })}>{copy.refer}</Button> : null}
        {item.assessments.length ? <section className="space-y-2"><h3 className="text-sm font-medium">{copy.assessmentHistory}</h3>{item.assessments.map((assessment) => <article key={assessment.assessmentVersion} className="rounded-md border p-3 text-sm">
          <p>{copy.assessmentVersion} <bdi dir="ltr">{assessment.assessmentVersion}</bdi> · {roleLabels[assessment.assessorRole] ?? copy.otherReviewerRole} · {assessment.decision === "compliant" ? copy.compliant : copy.nonCompliant}</p><p className="mt-1" dir="auto">{assessment.reason}</p><p className="mt-1 text-xs text-muted-foreground">{formatProjectDateTime(assessment.recordedAt, locale, timeZone)}</p>
        </article>)}</section> : <p className="text-sm text-muted-foreground">{copy.noAssessments}</p>}
        {mode === "review" && item.permissions.canAssess && !item.decision ? <div className="grid max-w-2xl gap-2 rounded-md border p-3">
          <Label htmlFor={`assessment-${item.alternativeId}`}>{copy.assessment}</Label>
          <select id={`assessment-${item.alternativeId}`} className="bg-background h-10 rounded-md border px-3" value={reviewDecision} disabled={busy} onChange={(event) => { markDirty(assessmentDraftKey(item.alternativeId)); setDecisionById((current) => ({ ...current, [item.alternativeId]: event.target.value })); }}>
            <option value="compliant">{copy.compliant}</option><option value="non_compliant">{copy.nonCompliant}</option>
          </select>
          <Label htmlFor={`reason-${item.alternativeId}`}>{copy.reason}</Label>
          <textarea id={`reason-${item.alternativeId}`} aria-required="true" className="bg-background min-h-20 rounded-md border p-3" dir="auto" maxLength={10000} value={reason} disabled={busy} onChange={(event) => { markDirty(assessmentDraftKey(item.alternativeId)); setReasonById((current) => ({ ...current, [item.alternativeId]: event.target.value })); }} />
          <div className="flex flex-wrap gap-2"><Button variant="outline" disabled={busy || !reason.trim()} onClick={() => void mutate(`/${encodeURIComponent(item.alternativeId)}/committee-assessments`, { ...versionedPayload, decision: reviewDecision, reason: reason.trim() }).then((saved) => { if (saved) {
            setReasonById((current) => ({ ...current, [item.alternativeId]: "" }));
            setDecisionById((current) => ({ ...current, [item.alternativeId]: "compliant" }));
            clearDirty(assessmentDraftKey(item.alternativeId));
          } })}>{copy.recordAssessment}</Button>
          </div>
        </div> : null}
        {mode === "review" && item.permissions.canDecide && !item.decision ? <div className="grid max-w-2xl gap-2 rounded-md border p-3 sm:grid-cols-[minmax(12rem,1fr)_auto]">
          <Label className="grid gap-2 text-sm sm:col-span-2" htmlFor={`final-reason-${item.alternativeId}`}>{copy.finalDecisionReason}
            <textarea id={`final-reason-${item.alternativeId}`} aria-required="true" className="bg-background min-h-20 rounded-md border p-3" dir="auto" maxLength={10000} value={finalReason} disabled={busy} onChange={(event) => { markDirty(finalDecisionDraftKey(item.alternativeId)); setFinalReasonById((current) => ({ ...current, [item.alternativeId]: event.target.value })); }} />
          </Label>
          <select aria-label={copy.finalDecision} className="bg-background h-10 rounded-md border px-3" value={finalDecision} disabled={busy} onChange={(event) => { markDirty(finalDecisionDraftKey(item.alternativeId)); setFinalDecisionById((current) => ({ ...current, [item.alternativeId]: event.target.value as "admissible" | "not_admissible" })); }}>
            <option value="admissible">{copy.admissible}</option><option value="not_admissible">{copy.notAdmissible}</option>
          </select>
          <Button disabled={busy || !finalReason.trim() || configurationVersion === undefined} onClick={() => void mutate(`/${encodeURIComponent(item.alternativeId)}/commands:decide`, { ...versionedPayload, expected_configuration_version: configurationVersion, decision: finalDecision, reason: finalReason.trim() }).then((saved) => { if (saved) {
            setFinalReasonById((current) => ({ ...current, [item.alternativeId]: "" }));
            setFinalDecisionById((current) => ({ ...current, [item.alternativeId]: "admissible" }));
            clearDirty(finalDecisionDraftKey(item.alternativeId));
          } })}>{copy.recordFinalDecision}</Button>
        </div> : null}
        {mode === "review" && item.referral && !item.decision && (item.permissions.canAssess || item.permissions.canDecide) && !item.permissions.canDecide ? <p className="text-xs text-muted-foreground">{copy.decisionGate}</p> : null}
        {item.decision ? <div className="rounded-md border p-3 text-sm"><p className="font-medium">{copy.finalDecision}: {item.decision.decision === "admissible" ? copy.admissible : copy.notAdmissible}</p><p className="mt-1" dir="auto">{item.decision.reason}</p><p className="mt-1 text-xs text-muted-foreground">{formatProjectDateTime(item.decision.decidedAt, locale, timeZone)}</p>{item.decision.eligibleForFutureRecommendation ? <p className="mt-2">{copy.futureRecommendationCandidate}</p> : null}</div> : null}
      </CardContent>
    </Card>;
  }

  if (mode === "contractor" && (!alternativesAllowed || bidVersion < 1)) return null;
  return <section lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="space-y-4">
    <header><h2 className="text-lg font-semibold">{copy.title}</h2><p className="text-sm text-muted-foreground">{copy.description}</p></header>
    {mode === "contractor" ? <Card><CardContent className="grid gap-3 pt-6">
      <Label htmlFor="alternative-title">{copy.alternativeTitle}</Label><Input id="alternative-title" aria-required="true" dir="auto" maxLength={240} value={title} onChange={(event) => { markDirty(createDraftKey); setTitle(event.target.value); }} disabled={busy} />
      <Label htmlFor="alternative-rationale">{copy.rationale}</Label><textarea id="alternative-rationale" aria-required="true" className="bg-background min-h-24 rounded-md border p-3" dir="auto" maxLength={10000} value={rationale} onChange={(event) => { markDirty(createDraftKey); setRationale(event.target.value); }} disabled={busy} />
      <Button className="w-fit" disabled={busy || !title.trim() || !rationale.trim()} onClick={() => void create()}>{copy.create}</Button>
    </CardContent></Card> : null}
    {hasUnsavedChanges ? <p role="status" className="text-sm text-muted-foreground">{copy.unsavedChanges}</p> : null}
    {loading ? <p role="status" className="text-sm text-muted-foreground">{copy.loading}</p> : null}
    {message ? <p role="status" aria-live="polite" className="text-sm">{message}</p> : null}
    {!loading && list?.alternatives.length === 0 ? <p className="rounded-lg border p-4 text-sm text-muted-foreground">{copy.empty}</p> : null}
    {list?.alternatives.map(renderAlternative)}
  </section>;
}

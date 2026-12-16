"use client";

import { ShortRef } from "@/components/short-ref";
import { type FormEvent, useRef, useState } from "react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useUnsavedDashboardNavigation } from "@/lib/hooks/use-unsaved-dashboard-navigation";

import { programmeCopy } from "./programme-copy";
import { ProgrammeSourcePreview } from "./programme-source-preview";
import { parseProgrammeCsv, ProgrammeCsvFormatError, PROGRAMME_CSV_MAX_ACTIVITIES, PROGRAMME_CSV_MAX_BYTES, validateProgrammeActivities, type ProgrammeCsvIssue } from "./programme-csv";
import { decodeP6Bytes, looksLikeP6File, P6FormatError, parseP6Programme, type P6ImportSummary } from "./programme-p6";

import { FileDropInput } from "@/components/file-drop-input";
type Locale = "en" | "ar";
type Activity = { activity_id: string; discipline: string; planned_start: string; planned_end: string; duration_days: number | null; calendar_ref: string | null; predecessors: string[]; resources: string[]; milestone_ref: string | null; critical_path: boolean; cash_flow: Array<{ period: string; amount_minor: number; currency: string }> };
type ActualDraft = { activity_id: string; included: boolean; percent_complete: string; actual_start: string; actual_end: string };
type ScheduleComparison = { activity_id: string; critical_path: boolean; planned_start: string | null; actual_start: string | null; start_variance_calendar_days: number | null; planned_end: string | null; actual_end: string | null; end_variance_calendar_days: number | null; percent_complete: number | null; critical_activity_delayed: boolean; completion_variance_percent_points: null; completion_variance_status: string };
export type ProgrammeWorkspaceData = { contract_id: string; contract_business_version: number; contract_record_version: number; programme_status: string; capabilities: { can_submit: boolean; can_review: boolean; can_override_date: boolean; can_report: boolean }; completion_date: string | null; completion_date_source_ref: object | null; approved_programme_ref: { recordType?: string; recordId?: string; businessVersion?: number; record_id?: string; business_version?: number } | null; revisions: Array<{ programme_id: string; revision_id: string; business_version: number; record_version: number; status: string; contract_business_version: number; source_file_version_id: string | null; planned_completion_date: string; activities: Activity[]; created_by_customer_account_id: string; created_at: string; updated_at: string; submitted_at: string | null }>; reviews: Array<{ programme_id: string; programme_revision_id: string; business_version: number; decision: string; reason: string | null; role_reference: string; resident_engineer_override: boolean; contract_completion_date: string | null; planned_completion_date: string; actor_customer_account_id: string; event_id: string; recorded_at: string }>; weekly_reports: Array<{ report_id: string; baseline: { programme_id: string; business_version: number }; week_ending: string; actuals: Array<{ activity_id: string; actual_start: string | null; actual_end: string | null; percent_complete: number }>; schedule_comparison?: ScheduleComparison[]; correction_of_report_id: string | null; correction_reason: string | null; submitted_by_customer_account_id: string; recorded_at: string }> };
type Workspace = ProgrammeWorkspaceData;
type Props = { contractId: string; projectId: string; locale: Locale; timeZone: string; initial: Workspace };

function csrfToken(): string | null {
  if (typeof document === "undefined") return null;
  return document.cookie.match(/(?:^|;\s*)blueprint-csrf=([^;]+)/)?.[1] ?? null;
}

function emptyActivity(): Activity { return { activity_id: "", discipline: "", planned_start: "", planned_end: "", duration_days: null, calendar_ref: null, predecessors: [], resources: [], milestone_ref: null, critical_path: false, cash_flow: [] }; }

function actualDraftsFor(workspace: ProgrammeWorkspaceData): ActualDraft[] {
  const baselineId = workspace.approved_programme_ref?.recordId ?? workspace.approved_programme_ref?.record_id;
  const baselineVersion = workspace.approved_programme_ref?.businessVersion ?? workspace.approved_programme_ref?.business_version;
  const baseline = baselineId && baselineVersion
    ? workspace.revisions.find((revision) => revision.programme_id === baselineId && revision.business_version === baselineVersion)
    : undefined;
  return (baseline?.activities ?? []).map((activity) => ({ activity_id: activity.activity_id, included: false, percent_complete: "", actual_start: "", actual_end: "" }));
}

export function ProgrammeWorkspace({ contractId, locale, timeZone, initial }: Props) {
  const copy = programmeCopy[locale];
  const { hasUnsavedChanges, markDirty, clearDirty } = useUnsavedDashboardNavigation(copy.leaveUnsavedConfirm);
  const formatNumber = (value: number) => new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-US").format(value);
  const formatDateTime = (value: string) => {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return value;
    try {
      return new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone,
      }).format(date);
    } catch {
      return new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "UTC",
      }).format(date);
    }
  };
  const [workspace, setWorkspace] = useState(initial);
  const [plannedDate, setPlannedDate] = useState(initial.revisions.at(-1)?.planned_completion_date ?? "");
  const [activities, setActivities] = useState<Activity[]>(initial.revisions.at(-1)?.activities ?? [emptyActivity()]);
  const [cashFlowDrafts, setCashFlowDrafts] = useState<Record<number, string>>({});
  const [cashFlowErrors, setCashFlowErrors] = useState<Record<number, string>>({});
  const [programmeId, setProgrammeId] = useState(initial.revisions.at(-1)?.programme_id ?? "");
  const [sourceId, setSourceId] = useState(initial.revisions.at(-1)?.source_file_version_id ?? "");
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [draftNeedsSave, setDraftNeedsSave] = useState(false);
  const [activityImportIssues, setActivityImportIssues] = useState<ProgrammeCsvIssue[]>([]);
  const [p6Summary, setP6Summary] = useState<P6ImportSummary | null>(null);
  const [activityValidationMessage, setActivityValidationMessage] = useState("");
  const [sourceFileInputKey, setSourceFileInputKey] = useState(0);
  const [reviewDecision, setReviewDecision] = useState<"approve" | "reject">("approve");
  const [reason, setReason] = useState("");
  const [override, setOverride] = useState(false);
  const [weekEnding, setWeekEnding] = useState("");
  const [actualDrafts, setActualDrafts] = useState<ActualDraft[]>(() => actualDraftsFor(initial));
  const [correctionId, setCorrectionId] = useState("");
  const [correctionReason, setCorrectionReason] = useState("");
  const weeklyCommandIds = useRef<Partial<Record<"report" | "correction", { payload: string; id: string }>>>({});
  const [working, setWorking] = useState(false);
  const [message, setMessage] = useState("");

  const latest = workspace.revisions.at(-1);
  const baselineId = workspace.approved_programme_ref?.recordId ?? workspace.approved_programme_ref?.record_id;
  const baselineVersion = workspace.approved_programme_ref?.businessVersion ?? workspace.approved_programme_ref?.business_version;
  const baselineRevision = baselineId && baselineVersion ? workspace.revisions.find((revision) => revision.programme_id === baselineId && revision.business_version === baselineVersion) : undefined;
  const activitiesByProgrammeRevision = new Map<string, Map<string, Activity>>(
    workspace.revisions.map((revision) => [
      `${revision.programme_id}:${revision.business_version}`,
      new Map<string, Activity>(revision.activities.map((activity) => [activity.activity_id, activity] as const)),
    ] as const),
  );
  const supersededReportIds = new Set(workspace.weekly_reports.map((report) => report.correction_of_report_id).filter((id): id is string => id !== null));
  const correctionCandidates = workspace.weekly_reports.filter((report) => !supersededReportIds.has(report.report_id) && baselineRevision !== undefined && report.week_ending === weekEnding
    && report.baseline.programme_id === baselineRevision?.programme_id
    && report.baseline.business_version === baselineRevision.business_version);
  const canReview = workspace.capabilities.can_review && latest?.status === "Submitted";

  async function refresh() {
    const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/programme`, { cache: "no-store" });
    const body = await response.json();
    if (response.ok && body.status === "ready") {
      setWorkspace(body.workspace);
      setActualDrafts(actualDraftsFor(body.workspace));
      const last = body.workspace.revisions.at(-1);
      if (last) { setProgrammeId(last.programme_id); setPlannedDate(last.planned_completion_date); setActivities(last.activities); setSourceId(last.source_file_version_id ?? ""); }
    }
  }

  async function command(kind: "draft" | "submit" | "review" | "weekly", body: Record<string, unknown>, targetProgrammeId?: string, commandId = crypto.randomUUID()) {
    const csrf = csrfToken();
    if (!csrf) { setMessage(copy.failed); return; }
    setWorking(true); setMessage("");
    try {
      const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/programme/command`, {
        method: "POST", headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
        body: JSON.stringify({ commandId, kind, ...(targetProgrammeId ? { programmeId: targetProgrammeId } : {}), body }),
      });
      const result = await response.json();
      if (!response.ok) { setMessage(response.status === 409 ? copy.conflict : response.status === 403 ? copy.unavailableAction : copy.failed); return; }
      if (kind === "draft" && !sourceFile) clearDirty("programme:draft");
      if (kind === "draft" && !sourceFile) { setDraftNeedsSave(false); setActivityValidationMessage(""); }
      if (kind === "review") {
        clearDirty("programme:review");
        setReason("");
        setOverride(false);
        setReviewDecision("approve");
      }
      if (kind === "weekly") {
        weeklyCommandIds.current = {};
        clearDirty("programme:weekly");
        setWeekEnding("");
        setCorrectionId("");
        setCorrectionReason("");
        setActualDrafts(actualDraftsFor(workspace));
      }
      await refresh();
      setMessage(kind === "draft" ? copy.saveSuccess : kind === "submit" ? copy.submitSuccess : kind === "review" ? copy.reviewSuccess : copy.reportSuccess);
    } catch { setMessage(copy.failed); }
    finally { setWorking(false); }
  }

  async function saveDraft(event: FormEvent) {
    event.preventDefault();
    if (!validateActivities()) return;
    if (!validateCashFlowDrafts()) return;
    await command("draft", {
      ...(programmeId ? { programme_id: programmeId } : {}),
      expected_contract_business_version: workspace.contract_business_version,
      expected_contract_record_version: workspace.contract_record_version,
      planned_completion_date: plannedDate,
      source_file_version_id: sourceId || null,
      activities,
    });
  }

  async function uploadSource(event: FormEvent) {
    event.preventDefault();
    if (!programmeId || !latest || !sourceFile) { setMessage(copy.fileRequired); return; }
    const isP6 = looksLikeP6File(sourceFile.name);
    if (sourceFile.size > PROGRAMME_CSV_MAX_BYTES) { setMessage(isP6 ? copy.p6FileTooLarge : copy.csvFileTooLarge); return; }
    setWorking(true);
    let imported: ReturnType<typeof parseProgrammeCsv>;
    let summary: P6ImportSummary | null = null;
    try {
      if (isP6) {
        const p6 = parseP6Programme(sourceFile.name, decodeP6Bytes(new Uint8Array(await sourceFile.arrayBuffer())));
        imported = { activities: p6.activities, issues: validateProgrammeActivities(p6.activities) };
        summary = p6.summary;
      } else imported = parseProgrammeCsv(await sourceFile.text());
    }
    catch (error) {
      setMessage(error instanceof P6FormatError
        ? error.code === "multiple-projects" ? copy.p6MultipleProjects
          : error.code === "no-project" ? copy.p6NoProject
            : error.code === "empty" ? copy.p6Empty
              : error.code === "limit" ? copy.p6ActivityLimit
                : copy.p6Unrecognized
        : isP6 ? copy.p6Unrecognized
        : error instanceof ProgrammeCsvFormatError
        ? error.code === "headers" ? copy.csvHeadersInvalid
          : error.code === "empty" ? copy.csvEmpty
            : error.code === "limit" ? copy.csvActivityLimit
              : copy.csvRowMalformed.replace("{row}", String(error.row ?? ""))
        : copy.csvStructureInvalid);
      setWorking(false);
      return;
    }
    const csrf = csrfToken();
    if (!csrf) { setMessage(copy.failed); setWorking(false); return; }
    const form = new FormData(); form.set("programmeId", programmeId); form.set("version", String(latest.business_version)); form.set("commandId", crypto.randomUUID()); form.set("file", sourceFile);
    try {
      const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/programme/source`, { method: "POST", headers: { "X-CSRF-Token": csrf }, body: form });
      const result = await response.json();
      if (!response.ok || !result.data?.file_version_id) { setMessage(response.status === 403 ? copy.unavailableAction : copy.failed); return; }
      setSourceId(result.data.file_version_id);
      setActivities(imported.activities);
      setCashFlowDrafts({});
      setCashFlowErrors({});
      setActivityImportIssues(imported.issues);
      setP6Summary(summary);
      setActivityValidationMessage("");
      setDraftNeedsSave(true);
      setSourceFile(null);
      setSourceFileInputKey((key) => key + 1);
      setMessage(imported.issues.length ? copy.csvReviewIssues : summary
        ? copy.p6Imported.replace("{count}", formatNumber(summary.activityCount)).replace("{project}", summary.projectName ?? "—")
          .replace("{milestones}", formatNumber(summary.milestoneCount)).replace("{critical}", formatNumber(summary.criticalCount)).replace("{links}", formatNumber(summary.relationshipCount))
        : copy.sourceUploaded);
    } catch { setMessage(copy.failed); }
    finally { setWorking(false); }
  }

  async function submitReview(event: FormEvent) {
    event.preventDefault();
    if (!latest) return;
    await command("review", {
      decision: reviewDecision,
      expected_contract_business_version: workspace.contract_business_version,
      expected_contract_record_version: workspace.contract_record_version,
      expected_programme_business_version: latest.business_version,
      reason: reason || null,
      resident_engineer_override: override,
    }, latest.programme_id);
  }

  async function submitProgramme(event: FormEvent) {
    event.preventDefault();
    if (!latest) return;
    if (draftNeedsSave || sourceFile || !sourceId || activityImportIssues.length > 0) { setActivityValidationMessage(copy.saveCorrectedDraftFirst); return; }
    if (!validateActivities()) return;
    if (!validateCashFlowDrafts()) return;
    await command("submit", {
      expected_contract_business_version: workspace.contract_business_version,
      expected_contract_record_version: workspace.contract_record_version,
      expected_programme_business_version: latest.business_version,
    }, latest.programme_id);
  }

  async function submitWeekly(event: FormEvent) {
    event.preventDefault();
    const selected = actualDrafts.filter((actual) => actual.included);
    if (selected.length === 0) { setMessage(copy.selectActivities); return; }
    if (correctionCandidates.length > 0 && !correctionId) { setMessage(copy.chooseCorrection); return; }
    if (selected.some((actual) => actual.percent_complete.trim() === "" || !Number.isFinite(Number(actual.percent_complete)) || Number(actual.percent_complete) < 0 || Number(actual.percent_complete) > 100)) { setMessage(copy.invalidPercentComplete); return; }
    if (selected.some((actual) => actual.actual_start && actual.actual_end && actual.actual_end < actual.actual_start)) { setMessage(copy.actualDateOrderInvalid); return; }
    const actuals = selected.map((actual) => ({
      activity_id: actual.activity_id,
      percent_complete: Number(actual.percent_complete),
      actual_start: actual.actual_start || null,
      actual_end: actual.actual_end || null,
    }));
    if (correctionId && !correctionReason.trim()) { setMessage(copy.correctionReasonRequired); return; }
    const body = { expected_contract_business_version: workspace.contract_business_version, week_ending: weekEnding, actuals, correction_of_report_id: correctionId || null, correction_reason: correctionReason || null };
    const identity = correctionId ? "correction" : "report";
    const payload = JSON.stringify(body);
    const previous = weeklyCommandIds.current[identity];
    const commandId = previous?.payload === payload ? previous.id : crypto.randomUUID();
    weeklyCommandIds.current[identity] = { payload, id: commandId };
    await command("weekly", body, undefined, commandId);
  }

  function updateActualDraft(index: number, changes: Partial<ActualDraft>) {
    weeklyCommandIds.current = {};
    markDirty("programme:weekly");
    setActualDrafts((rows) => rows.map((actual, row) => row === index ? { ...actual, ...changes } : actual));
  }

  function updateActivity<K extends keyof Activity>(index: number, key: K, value: Activity[K]) {
    markDirty("programme:draft");
    setDraftNeedsSave(true);
    setActivityValidationMessage("");
    setActivityImportIssues((issues) => issues.filter((issue) => issue.row !== index + 2 || issue.field !== key));
    setActivities((list) => list.map((activity, row) => row === index ? { ...activity, [key]: value } : activity));
  }

  function validateActivities(): boolean {
    if (activities.length > PROGRAMME_CSV_MAX_ACTIVITIES) {
      setActivityValidationMessage(copy.activityLimitExceeded);
      return false;
    }
    const currentIssues = validateProgrammeActivities(activities);
    const issuesByField = new Map<string, ProgrammeCsvIssue>();
    for (const issue of [...activityImportIssues, ...currentIssues]) issuesByField.set(`${issue.row}:${issue.field}`, issue);
    const allIssues = [...issuesByField.values()];
    setActivityImportIssues(allIssues);
    if (activities.length === 0 || allIssues.length > 0) { setActivityValidationMessage(copy.activityFieldsInvalid); return false; }
    setActivityValidationMessage("");
    return true;
  }

  function removeActivity(index: number) {
    markDirty("programme:draft");
    setDraftNeedsSave(true);
    const reindex = <T,>(current: Record<number, T>): Record<number, T> => Object.fromEntries(
      Object.entries(current).flatMap(([key, value]) => {
        const row = Number(key);
        if (row === index) return [];
        return [[row < index ? row : row - 1, value]];
      }),
    ) as Record<number, T>;
    setActivities((rows) => rows.filter((_, row) => row !== index));
    setCashFlowDrafts(reindex);
    setCashFlowErrors(reindex);
    setActivityImportIssues((issues) => issues.flatMap((issue) => issue.row === index + 2 ? [] : [{ ...issue, row: issue.row > index + 2 ? issue.row - 1 : issue.row }]));
  }

  function addActivity() {
    if (activities.length >= PROGRAMME_CSV_MAX_ACTIVITIES) {
      setActivityValidationMessage(copy.activityLimitReached);
      return;
    }
    markDirty("programme:draft");
    setDraftNeedsSave(true);
    setActivityValidationMessage("");
    setActivities((rows) => [...rows, emptyActivity()]);
  }

  function isCashFlow(value: unknown): value is Activity["cash_flow"] {
    return Array.isArray(value) && value.every((entry) => entry && typeof entry === "object"
      && typeof entry.period === "string" && typeof entry.amount_minor === "number" && Number.isSafeInteger(entry.amount_minor) && entry.amount_minor >= 0
      && entry.amount_minor <= 9_000_000_000_000_000
      && /^\d{4}-\d{2}-\d{2}$/.test(entry.period) && !Number.isNaN(Date.parse(`${entry.period}T00:00:00Z`))
      && new Date(`${entry.period}T00:00:00Z`).toISOString().slice(0, 10) === entry.period
      && typeof entry.currency === "string" && /^[A-Z]{3}$/.test(entry.currency))
      && new Set(value.map((entry) => entry.period)).size === value.length;
  }

  function validateCashFlowDrafts(): boolean {
    const errors: Record<number, string> = {};
    for (const [indexText, value] of Object.entries(cashFlowDrafts)) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(value);
      } catch {
        errors[Number(indexText)] = copy.cashFlowInvalid;
        continue;
      }
      if (!isCashFlow(parsed)) errors[Number(indexText)] = copy.cashFlowInvalid;
    }
    setCashFlowErrors(errors);
    return Object.keys(errors).length === 0;
  }

  const hasCashFlowErrors = Object.keys(cashFlowErrors).length > 0;

  return (
    <div lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="flex flex-col gap-6">
      {hasUnsavedChanges ? <Alert role="status"><AlertDescription>{copy.unsavedChanges}</AlertDescription></Alert> : null}
      <Card><CardHeader><CardTitle>{copy.status}</CardTitle><CardDescription>{copy.contract} <bdi dir="ltr">{workspace.contract_id.slice(0, 8)}</bdi> · {workspace.programme_status === "BaselineLocked" ? copy.locked : copy.pending}</CardDescription></CardHeader><CardContent className="space-y-2">
        <p className="text-sm">{copy.completionDate}: <bdi dir="ltr">{workspace.completion_date ?? "—"}</bdi></p>
        {!workspace.completion_date || !workspace.completion_date_source_ref ? <Alert><AlertDescription>{copy.completionUnavailable}</AlertDescription></Alert> : null}
      </CardContent></Card>

      <Card><CardHeader><CardTitle>{copy.revisions}</CardTitle><CardDescription>{workspace.revisions.length ? `${new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-US").format(workspace.revisions.length)} ${copy.revisionCount}` : copy.empty}</CardDescription></CardHeader><CardContent className="space-y-3">
        {workspace.revisions.map((revision) => <article id={`programme-revision-${revision.revision_id}`} key={revision.revision_id} className="scroll-mt-6 rounded-lg border p-4">
          <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-medium">{copy.version} <bdi dir="ltr">{revision.business_version}</bdi></h3><Badge variant="outline">{statusLabel(revision.status, copy)}</Badge></div>
          <p className="mt-2 text-sm text-muted-foreground">{copy.plannedDate}: <bdi dir="ltr">{revision.planned_completion_date}</bdi> · {copy.sourceFile}: <bdi dir="ltr">{revision.source_file_version_id?.slice(0, 8) ?? "—"}</bdi></p>
          {revision.source_file_version_id ? <ProgrammeSourcePreview contractId={contractId} programmeId={revision.programme_id} version={revision.business_version} fileVersionId={revision.source_file_version_id} locale={locale} /> : null}
          <p className="mt-1 text-xs text-muted-foreground">{copy.author}: <ShortRef id={revision.created_by_customer_account_id} /> · {copy.recorded} <time dateTime={revision.created_at} dir="auto">{formatDateTime(revision.created_at)}</time></p>
          {revision.submitted_at ? <p className="mt-1 text-xs text-muted-foreground">{copy.recorded} <time dateTime={revision.submitted_at} dir="auto">{formatDateTime(revision.submitted_at)}</time></p> : null}
          <ul className="mt-3 space-y-2 text-sm">{revision.activities.map((activity) => <li key={activity.activity_id} className="rounded-md bg-muted/40 p-2"><div className="flex flex-wrap gap-x-2"><bdi dir="auto">{activity.activity_id}</bdi><span>·</span><bdi dir="auto">{activity.discipline}</bdi><span>·</span><bdi dir="ltr">{activity.planned_start} → {activity.planned_end}</bdi><span>·</span>{copy.durationDays}: {activity.duration_days === null ? "—" : formatNumber(activity.duration_days)}</div><div className="mt-1 flex flex-wrap gap-x-2 text-xs text-muted-foreground">{activity.calendar_ref ? <span>{copy.calendar}: <bdi dir="auto">{activity.calendar_ref}</bdi></span> : null}{activity.predecessors.length ? <span>{copy.predecessors}: <bdi dir="auto">{activity.predecessors.join(", ")}</bdi></span> : null}{activity.resources.length ? <span>{copy.resources}: <bdi dir="auto">{activity.resources.join(", ")}</bdi></span> : null}{activity.milestone_ref ? <span>{copy.milestone}: <bdi dir="auto">{activity.milestone_ref}</bdi></span> : null}{activity.critical_path ? <span>{copy.criticalPathActivity}</span> : null}</div>{activity.cash_flow.length ? <p className="mt-1 text-xs text-muted-foreground">{copy.cashFlow}: {activity.cash_flow.map((entry, index) => <span key={`${entry.period}:${index}`}><bdi dir="auto">{entry.period}</bdi> · <bdi dir="ltr">{formatNumber(entry.amount_minor)} {entry.currency}</bdi>; </span>)}</p> : null}</li>)}</ul>
        </article>)}
      </CardContent></Card>

      {workspace.capabilities.can_submit && (latest?.status === "Draft" || !latest || latest.status === "Rejected") ? <Card><CardHeader><CardTitle>{copy.draft}</CardTitle><CardDescription>{copy.activityJsonHint}</CardDescription></CardHeader><CardContent><form onSubmit={saveDraft}><fieldset disabled={working} className="space-y-4">
        <div className="space-y-2"><Label htmlFor="planned-completion">{copy.plannedCompletion}</Label><Input id="planned-completion" type="date" required value={plannedDate} onChange={(event) => { markDirty("programme:draft"); setDraftNeedsSave(true); setPlannedDate(event.target.value); }} /></div>
        <h3 className="font-medium">{copy.activityReviewHeading}</h3><div className="space-y-3">{activities.map((activity, index) => <fieldset key={`${index}-${activity.activity_id}`} className="grid gap-3 rounded-lg border p-4 sm:grid-cols-2">
          <legend className="px-1 text-sm font-medium">{copy.activities} {index + 1}</legend>
          <Field id={`activity-${index}-id`} label={copy.activityId} required value={activity.activity_id} onChange={(value) => updateActivity(index, "activity_id", value)} />
          <Field id={`activity-${index}-discipline`} label={copy.discipline} required value={activity.discipline} onChange={(value) => updateActivity(index, "discipline", value)} />
          <Field id={`activity-${index}-planned-start`} label={copy.plannedStart} required type="date" value={activity.planned_start} onChange={(value) => updateActivity(index, "planned_start", value)} />
          <Field id={`activity-${index}-planned-end`} label={copy.plannedEnd} required type="date" value={activity.planned_end} onChange={(value) => updateActivity(index, "planned_end", value)} />
          <Field id={`activity-${index}-duration`} label={copy.durationDays} type="number" value={activity.duration_days === null ? "" : String(activity.duration_days)} onChange={(value) => updateActivity(index, "duration_days", value.trim() === "" ? null : Number(value))} />
          <Field id={`activity-${index}-calendar`} label={copy.calendar} value={activity.calendar_ref ?? ""} onChange={(value) => updateActivity(index, "calendar_ref", value || null)} />
          <Field id={`activity-${index}-predecessors`} label={copy.predecessorIds} value={activity.predecessors.join(", ")} onChange={(value) => updateActivity(index, "predecessors", value.split(",").map((part) => part.trim()).filter(Boolean))} />
          <Field id={`activity-${index}-resources`} label={copy.resources} value={activity.resources.join(", ")} onChange={(value) => updateActivity(index, "resources", value.split(",").map((part) => part.trim()).filter(Boolean))} />
          <Field id={`activity-${index}-milestone`} label={copy.milestoneReference} value={activity.milestone_ref ?? ""} onChange={(value) => updateActivity(index, "milestone_ref", value || null)} />
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={activity.critical_path} onChange={(event) => updateActivity(index, "critical_path", event.target.checked)} />{copy.criticalPathActivity}</label>
          <div className="space-y-2 sm:col-span-2"><Label htmlFor={`activity-${index}-cash-flow`}>{copy.cashFlow}</Label><Textarea id={`activity-${index}-cash-flow`} dir="ltr" className="min-h-20 font-mono" value={cashFlowDrafts[index] ?? JSON.stringify(activity.cash_flow, null, 2)} aria-invalid={Boolean(cashFlowErrors[index])} aria-describedby={cashFlowErrors[index] ? `activity-${index}-cash-flow-error` : undefined} onChange={(event) => { markDirty("programme:draft"); setDraftNeedsSave(true); const value = event.target.value; setCashFlowDrafts((drafts) => ({ ...drafts, [index]: value })); try { const parsed: unknown = JSON.parse(value); if (isCashFlow(parsed)) { updateActivity(index, "cash_flow", parsed); setCashFlowErrors((errors) => { const next = { ...errors }; delete next[index]; return next; }); } else { setCashFlowErrors((errors) => ({ ...errors, [index]: copy.cashFlowInvalid })); } } catch { setCashFlowErrors((errors) => ({ ...errors, [index]: copy.cashFlowInvalid })); } }} />{cashFlowErrors[index] ? <p id={`activity-${index}-cash-flow-error`} className="text-sm text-destructive" role="alert">{cashFlowErrors[index]}</p> : null}</div>
          <Button type="button" variant="outline" onClick={() => removeActivity(index)} disabled={activities.length === 1}>{copy.removeActivity}</Button>
        </fieldset>)}<Button type="button" variant="outline" onClick={addActivity} disabled={activities.length >= PROGRAMME_CSV_MAX_ACTIVITIES}>{copy.addActivity}</Button>{activities.length >= PROGRAMME_CSV_MAX_ACTIVITIES ? <p className="text-sm text-muted-foreground" role="status">{copy.activityLimitReached}</p> : null}</div>
        <div className="rounded-lg border p-4"><Label htmlFor="programme-source">{copy.source}</Label><p className="my-2 text-sm text-muted-foreground">{copy.sourceUploadHint}</p><p className="mb-2 text-xs text-muted-foreground">{copy.csvFormat}</p><p className="mb-2 text-xs text-muted-foreground">{copy.p6Format}</p><div className="flex flex-wrap gap-2"><FileDropInput key={sourceFileInputKey} id="programme-source" type="file" accept=".csv,text/csv,.xer,.xml" onChange={(event) => { markDirty("programme:draft"); setDraftNeedsSave(true); setSourceFile(event.target.files?.[0] ?? null); }} /><Button type="button" variant="outline" onClick={uploadSource} disabled={working || !sourceFile || !programmeId || !latest}>{copy.upload}</Button></div></div>
        {p6Summary ? <P6Checks summary={p6Summary} copy={copy} formatNumber={formatNumber} /> : null}
        {activityImportIssues.length ? <Alert role="alert"><AlertDescription>{copy.csvIssuesTitle}<ul className="mt-2 list-disc ps-5">{activityImportIssues.map((issue) => <li key={`${issue.row}:${issue.field}`}><bdi dir="ltr">{copy.csvRow} {issue.row} · {issue.field}</bdi>: {copy.csvFieldInvalid}</li>)}</ul></AlertDescription></Alert> : null}
        {activities.length > PROGRAMME_CSV_MAX_ACTIVITIES ? <Alert role="alert"><AlertDescription>{copy.activityLimitExceeded}</AlertDescription></Alert> : activityValidationMessage ? <Alert role="alert"><AlertDescription>{activityValidationMessage}</AlertDescription></Alert> : null}
        {message === copy.csvStructureInvalid ? <Alert role="alert"><AlertDescription>{message}</AlertDescription></Alert> : null}
        <Button type="submit" disabled={working || hasCashFlowErrors || activities.length > PROGRAMME_CSV_MAX_ACTIVITIES}>{working ? copy.working : copy.draft}</Button>
        {latest?.status === "Draft" && sourceId ? <Button type="button" variant="secondary" className="ms-2" onClick={submitProgramme} disabled={working || hasCashFlowErrors || activities.length > PROGRAMME_CSV_MAX_ACTIVITIES || draftNeedsSave || Boolean(sourceFile) || activityImportIssues.length > 0}>{copy.submit}</Button> : null}
      </fieldset></form></CardContent></Card> : null}

      {canReview ? <Card><CardHeader><CardTitle>{copy.reviewTitle}</CardTitle></CardHeader><CardContent><form onSubmit={submitReview} className="space-y-4">
        <div className="flex flex-wrap gap-2"><Button type="button" variant={reviewDecision === "approve" ? "default" : "outline"} disabled={!workspace.completion_date || !workspace.completion_date_source_ref} onClick={() => { markDirty("programme:review"); setReviewDecision("approve"); }}>{copy.approve}</Button><Button type="button" variant={reviewDecision === "reject" ? "default" : "outline"} onClick={() => { markDirty("programme:review"); setReviewDecision("reject"); }}>{copy.reject}</Button></div>
        <Label htmlFor="review-reason">{copy.reason}</Label><Textarea id="review-reason" value={reason} onChange={(event) => { markDirty("programme:review"); setReason(event.target.value); }} required={reviewDecision === "reject" || override} />
        {workspace.capabilities.can_override_date ? <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={override} onChange={(event) => { markDirty("programme:review"); setOverride(event.target.checked); }} />{copy.override}</label> : null}
        <Button type="submit" disabled={working || (reviewDecision === "approve" && (!workspace.completion_date || !workspace.completion_date_source_ref))}>{working ? copy.working : copy.reviewTitle}</Button>
      </form></CardContent></Card> : null}

      {workspace.capabilities.can_report && workspace.programme_status === "BaselineLocked" ? <Card><CardHeader><CardTitle>{copy.progressTitle}</CardTitle><CardDescription>{copy.baseline}: <bdi dir="ltr">{baselineVersion ? `v${baselineVersion}` : "—"}</bdi></CardDescription></CardHeader><CardContent className="space-y-4"><form onSubmit={submitWeekly} className="space-y-4">
        <div className="space-y-2"><Label htmlFor="week-ending">{copy.weekEnding}</Label><Input id="week-ending" type="date" required value={weekEnding} onChange={(event) => { weeklyCommandIds.current = {}; markDirty("programme:weekly"); setWeekEnding(event.target.value); setCorrectionId(""); setCorrectionReason(""); }} /></div>
        {baselineRevision ? <fieldset className="space-y-3"><legend className="text-sm font-medium">{copy.actuals}</legend>{baselineRevision.activities.map((activity, index) => {
          const actual = actualDrafts[index];
          if (!actual || actual.activity_id !== activity.activity_id) return null;
          return <fieldset key={activity.activity_id} className="rounded-lg border p-4">
            <legend className="px-1 text-sm font-medium"><bdi dir="auto">{activity.activity_id}</bdi> · <bdi dir="auto">{activity.discipline}</bdi></legend>
            <p className="mb-3 text-xs text-muted-foreground">{copy.plannedStart}: <bdi dir="ltr">{activity.planned_start}</bdi> → {copy.plannedEnd}: <bdi dir="ltr">{activity.planned_end}</bdi></p>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={actual.included} onChange={(event) => updateActualDraft(index, { included: event.target.checked })} />{copy.includeActivity}</label>
            {actual.included ? <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <div className="space-y-2"><Label htmlFor={`actual-percent-${index}`}>{copy.percentComplete}</Label><Input id={`actual-percent-${index}`} type="number" min="0" max="100" step="any" required value={actual.percent_complete} onChange={(event) => updateActualDraft(index, { percent_complete: event.target.value })} /></div>
              <div className="space-y-2"><Label htmlFor={`actual-start-${index}`}>{copy.actualStart}</Label><Input id={`actual-start-${index}`} type="date" value={actual.actual_start} onChange={(event) => updateActualDraft(index, { actual_start: event.target.value })} /></div>
              <div className="space-y-2"><Label htmlFor={`actual-end-${index}`}>{copy.actualEnd}</Label><Input id={`actual-end-${index}`} type="date" value={actual.actual_end} onChange={(event) => updateActualDraft(index, { actual_end: event.target.value })} /></div>
            </div> : null}
          </fieldset>;
        })}</fieldset> : <p className="text-sm text-muted-foreground">{copy.noBaselineActivities}</p>}
        <div className="space-y-2"><Label htmlFor="correction-id">{copy.correctionOf}</Label><select id="correction-id" className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm" dir="ltr" value={correctionId} onChange={(event) => { weeklyCommandIds.current = {}; markDirty("programme:weekly"); setCorrectionId(event.target.value); if (!event.target.value) setCorrectionReason(""); }}><option value="">{copy.newReport}</option>{correctionCandidates.map((report) => <option key={report.report_id} value={report.report_id}>{report.week_ending} · {formatDateTime(report.recorded_at)} · {report.report_id.slice(0, 8)}</option>)}</select>{correctionCandidates.length > 0 ? <p className="text-xs text-muted-foreground">{copy.chooseCorrection}</p> : null}</div>
        {correctionId ? <div className="space-y-2"><Label htmlFor="correction-reason">{copy.correctionReason}</Label><Input id="correction-reason" dir="auto" value={correctionReason} onChange={(event) => { weeklyCommandIds.current = {}; markDirty("programme:weekly"); setCorrectionReason(event.target.value); }} required /></div> : null}
        <Button type="submit" disabled={working || !baselineRevision || baselineRevision.activities.length === 0}>{working ? copy.working : copy.report}</Button>
      </form>{baselineRevision ? <div className="rounded-lg border p-4"><h3 className="font-medium">{copy.baseline} · {copy.version} {baselineRevision.business_version}</h3><ul className="mt-2 space-y-1 text-sm">{baselineRevision.activities.map((activity) => <li key={activity.activity_id}><bdi dir="auto">{activity.activity_id}</bdi> · <bdi dir="ltr">{activity.planned_start} → {activity.planned_end}</bdi></li>)}</ul></div> : null}</CardContent></Card> : null}

      <Card><CardHeader><CardTitle>{copy.reviews}</CardTitle></CardHeader><CardContent className="space-y-3">{workspace.reviews.length === 0 ? <p className="text-sm text-muted-foreground">{copy.noReviews}</p> : workspace.reviews.map((review) => <article key={review.event_id} className="rounded-md border p-3 text-sm"><div className="flex flex-wrap justify-between gap-2"><b>{statusLabel(review.decision, copy)}</b><time dateTime={review.recorded_at} dir="auto">{formatDateTime(review.recorded_at)}</time></div><p className="mt-1 text-xs text-muted-foreground">{copy.version}: <bdi dir="ltr">v{review.business_version}</bdi> · {copy.revisionId}: <bdi dir="ltr">{review.programme_revision_id}</bdi></p><p className="mt-1 text-xs text-muted-foreground">{copy.reviewer}: <bdi dir="ltr">{review.actor_customer_account_id}</bdi></p><p className="mt-1"><bdi dir="auto">{review.reason || "—"}</bdi></p>{review.resident_engineer_override ? <p className="mt-1 text-muted-foreground">{copy.override}</p> : null}</article>)}</CardContent></Card>

      <Card><CardHeader><CardTitle>{copy.reports}</CardTitle><CardDescription>{copy.baseline}: <bdi dir="ltr">{baselineVersion ? `v${baselineVersion}` : "—"}</bdi></CardDescription></CardHeader><CardContent className="space-y-3">{workspace.weekly_reports.length === 0 ? <p className="text-sm text-muted-foreground">{copy.noReports}</p> : workspace.weekly_reports.map((report) => <article id={`weekly-report-${report.report_id}`} key={report.report_id} className="scroll-mt-6 rounded-md border p-3 text-sm"><div className="flex flex-wrap justify-between gap-2"><bdi dir="ltr">{report.week_ending}</bdi><span>{copy.baseline}: <bdi dir="ltr">v{report.baseline.business_version}</bdi></span></div>{supersededReportIds.has(report.report_id) ? <p className="mt-1 text-xs text-muted-foreground">{copy.supersededByCorrection}</p> : null}<p className="mt-1 text-xs text-muted-foreground">{copy.author}: <bdi dir="ltr">{report.submitted_by_customer_account_id}</bdi> · <time dateTime={report.recorded_at} dir="auto">{formatDateTime(report.recorded_at)}</time></p><ul className="mt-2 space-y-1">{report.actuals.map((actual) => { const planned = activitiesByProgrammeRevision.get(`${report.baseline.programme_id}:${report.baseline.business_version}`)?.get(actual.activity_id); return <li key={actual.activity_id} className="rounded-sm bg-muted/30 p-2"><bdi dir="auto">{actual.activity_id}</bdi> · {copy.plannedStart}: <bdi dir="ltr">{planned?.planned_start ?? "—"}</bdi> → <bdi dir="ltr">{planned?.planned_end ?? "—"}</bdi> · {copy.actualDates}: <bdi dir="ltr">{actual.actual_start ?? "—"} → {actual.actual_end ?? "—"}</bdi> · {copy.actualProgress}: {new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-US", { maximumFractionDigits: 1 }).format(actual.percent_complete)}%</li>; })}</ul>{report.correction_of_report_id ? <p className="mt-2 text-muted-foreground">{copy.correctionOf}: <bdi dir="ltr">{report.correction_of_report_id.slice(0, 8)}</bdi> · <bdi dir="auto">{report.correction_reason}</bdi></p> : null}</article>)}</CardContent></Card>
      {workspace.weekly_reports.some((report) => report.schedule_comparison?.length) ? <Card><CardHeader><CardTitle>{copy.scheduleComparison}</CardTitle><CardDescription>{copy.baseline}: <bdi dir="ltr">{baselineVersion ? `v${baselineVersion}` : "—"}</bdi></CardDescription></CardHeader><CardContent className="space-y-3">
        {workspace.weekly_reports.filter((report) => report.schedule_comparison?.length).map((report) => <section key={report.report_id} className="rounded-md border p-3">
          <h3 className="font-medium"><bdi dir="ltr">{report.week_ending}</bdi> · {copy.baseline} <bdi dir="ltr">v{report.baseline.business_version}</bdi></h3>
          <ul className="mt-2 space-y-2">{report.schedule_comparison?.map((comparison) => <li key={comparison.activity_id} className="rounded-sm bg-muted/30 p-2">
            <div className="flex flex-wrap gap-x-2"><bdi dir="auto">{comparison.activity_id}</bdi>{comparison.critical_path ? <span>{copy.criticalPathActivity}</span> : null}{comparison.critical_activity_delayed ? <span className="font-medium text-destructive">{copy.delayedCriticalActivity}</span> : null}</div>
            <p className="mt-1 text-xs text-muted-foreground">{copy.plannedStart}: <bdi dir="ltr">{comparison.planned_start ?? "—"}</bdi> → <bdi dir="ltr">{comparison.actual_start ?? "—"}</bdi> · {copy.startVariance}: <bdi dir="ltr">{comparison.start_variance_calendar_days === null ? "—" : new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-US", { signDisplay: "exceptZero" }).format(comparison.start_variance_calendar_days)}</bdi></p>
            <p className="text-xs text-muted-foreground">{copy.plannedEnd}: <bdi dir="ltr">{comparison.planned_end ?? "—"}</bdi> → <bdi dir="ltr">{comparison.actual_end ?? "—"}</bdi> · {copy.endVariance}: <bdi dir="ltr">{comparison.end_variance_calendar_days === null ? "—" : new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-US", { signDisplay: "exceptZero" }).format(comparison.end_variance_calendar_days)}</bdi></p>
            {comparison.completion_variance_percent_points === null ? <p className="text-xs text-muted-foreground">{copy.completionVarianceUnavailable}</p> : null}
          </li>)}</ul>
        </section>)}
      </CardContent></Card> : null}
      {message ? <Alert role="status"><AlertDescription>{message}</AlertDescription></Alert> : null}
    </div>
  );
}

function Field({ id, label, value, onChange, type = "text", required = false }: { id: string; label: string; value: string; onChange: (value: string) => void; type?: string; required?: boolean }) {
  return <div className="space-y-2"><Label htmlFor={id}>{label}</Label><Input id={id} type={type} value={value} required={required} onChange={(event) => onChange(event.target.value)} /></div>;
}

function statusLabel(status: string, copy: (typeof programmeCopy)[Locale]) {
  return status === "Draft" ? copy.statusDraft : status === "Submitted" ? copy.statusSubmitted : status === "Rejected" ? copy.statusRejected : status === "Approved" ? copy.statusApproved : status;
}

function P6Checks({ summary, copy, formatNumber }: { summary: P6ImportSummary; copy: (typeof programmeCopy)[Locale]; formatNumber: (value: number) => string }) {
  const listIds = (ids: string[]) => ids.slice(0, 20).join(", ") + (ids.length > 20 ? " …" : "");
  const lines = [
    summary.missingDateIds.length ? copy.p6MissingDates.replace("{count}", formatNumber(summary.missingDateIds.length)).replace("{ids}", listIds(summary.missingDateIds)) : null,
    summary.negativeFloatIds.length ? copy.p6NegativeFloat.replace("{count}", formatNumber(summary.negativeFloatIds.length)).replace("{ids}", listIds(summary.negativeFloatIds)) : null,
    summary.openStartIds.length + summary.openEndIds.length ? copy.p6OpenEnds.replace("{count}", formatNumber(new Set([...summary.openStartIds, ...summary.openEndIds]).size)).replace("{ids}", listIds([...new Set([...summary.openStartIds, ...summary.openEndIds])])) : null,
    summary.simplifiedRelationshipCount ? copy.p6SimplifiedLinks.replace("{count}", formatNumber(summary.simplifiedRelationshipCount)) : null,
    summary.externalRelationshipCount ? copy.p6ExternalLinks.replace("{count}", formatNumber(summary.externalRelationshipCount)) : null,
    summary.skippedSummaryCount ? copy.p6SkippedSummary.replace("{count}", formatNumber(summary.skippedSummaryCount)).replace("{links}", formatNumber(summary.summaryRelationshipCount)) : null,
  ].filter((line): line is string => line !== null);
  if (lines.length === 0) return null;
  return <Alert role="status"><AlertDescription>{copy.p6ChecksTitle}<ul className="mt-2 list-disc ps-5">{lines.map((line) => <li key={line}><bdi dir="auto">{line}</bdi></li>)}</ul></AlertDescription></Alert>;
}

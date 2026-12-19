"use client";

import { ShortRef } from "@/components/short-ref";
import { type FormEvent, useRef, useState } from "react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useUnsavedDashboardNavigation } from "@/lib/hooks/use-unsaved-dashboard-navigation";

import { programmeCopy } from "./programme-copy";
import { ProgrammeGantt } from "./programme-gantt";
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
type Props = { contractId: string; projectId: string; locale: Locale; timeZone: string; contractState?: string; initial: Workspace };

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

export function ProgrammeWorkspace({ contractId, locale, timeZone, contractState, initial }: Props) {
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
  const [messageArea, setMessageArea] = useState<"draft" | "review" | "weekly">("draft");
  const [editingIndex, setEditingIndex] = useState<number | null>(null);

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
    setWorking(true); setMessage(""); setMessageArea(kind === "review" ? "review" : kind === "weekly" ? "weekly" : "draft");
    try {
      const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/programme/command`, {
        method: "POST", headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
        body: JSON.stringify({ commandId, kind, ...(targetProgrammeId ? { programmeId: targetProgrammeId } : {}), body }),
      });
      const result = await response.json();
      if (!response.ok) { setMessage(response.status === 409 ? copy.conflict : response.status === 403 ? copy.unavailableAction : result?.code === "COMPLETION_DATE_MISMATCH" ? copy.dateMismatchRefused : result?.code === "INVALID_OVERRIDE" ? copy.overrideNotNeeded : result?.code === "COMPLETION_DATE_UNAVAILABLE" ? copy.completionUnavailable : copy.failed); return; }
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

  async function postDraft(body: Record<string, unknown>): Promise<boolean> {
    const csrf = csrfToken();
    if (!csrf) return false;
    const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/programme/command`, {
      method: "POST", headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
      body: JSON.stringify({ commandId: crypto.randomUUID(), kind: "draft", body }),
    });
    return response.ok;
  }

  async function latestRevision(): Promise<Workspace["revisions"][number] | undefined> {
    const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/programme`, { cache: "no-store" });
    const body = await response.json();
    return response.ok && body.status === "ready" ? body.workspace.revisions.at(-1) : undefined;
  }

  // Owner request 19 Dec 2026: one press reads the P6/CSV file, saves the draft if there is none yet,
  // attaches the original file and pins it. Before, a dummy draft had to be typed and saved first.
  async function uploadSource(event: FormEvent) {
    event.preventDefault();
    setMessageArea("draft");
    if (!sourceFile) { setMessage(copy.fileRequired); return; }
    const isP6 = looksLikeP6File(sourceFile.name);
    if (sourceFile.size > PROGRAMME_CSV_MAX_BYTES) { setMessage(isP6 ? copy.p6FileTooLarge : copy.csvFileTooLarge); return; }
    setWorking(true); setMessage(copy.readingFile);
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
    const readMessage = summary
      ? copy.p6Imported.replace("{count}", formatNumber(summary.activityCount)).replace("{project}", summary.projectName ?? "—")
        .replace("{milestones}", formatNumber(summary.milestoneCount)).replace("{critical}", formatNumber(summary.criticalCount)).replace("{links}", formatNumber(summary.relationshipCount))
      : copy.fileRead.replace("{count}", formatNumber(imported.activities.length)).replace("{name}", sourceFile.name);
    const showForCorrection = () => {
      markDirty("programme:draft");
      setActivities(imported.activities);
      setCashFlowDrafts({}); setCashFlowErrors({});
      setActivityImportIssues(imported.issues);
      setP6Summary(summary);
      setDraftNeedsSave(true);
    };
    const csrf = csrfToken();
    if (!csrf) { setMessage(copy.failed); setWorking(false); return; }
    try {
      const draftBase = {
        expected_contract_business_version: workspace.contract_business_version,
        expected_contract_record_version: workspace.contract_record_version,
        planned_completion_date: plannedDate || imported.activities.reduce((last, activity) => activity.planned_end > last ? activity.planned_end : last, ""),
      };
      let target = latest?.status === "Draft" ? latest : undefined;
      if (!target) {
        if (imported.issues.length > 0) { showForCorrection(); setMessage(`${readMessage} ${copy.csvReviewIssues}`); return; }
        if (!(await postDraft({ ...(programmeId ? { programme_id: programmeId } : {}), ...draftBase, source_file_version_id: null, activities: imported.activities }))) { showForCorrection(); setMessage(copy.failed); return; }
        target = await latestRevision();
        if (!target || target.status !== "Draft") { showForCorrection(); setMessage(copy.failed); return; }
      }
      const form = new FormData(); form.set("programmeId", target.programme_id); form.set("version", String(target.business_version)); form.set("commandId", crypto.randomUUID()); form.set("file", sourceFile);
      const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/programme/source`, { method: "POST", headers: { "X-CSRF-Token": csrf }, body: form });
      const result = await response.json();
      if (!response.ok || !result.data?.file_version_id) { showForCorrection(); setMessage(response.status === 403 ? copy.unavailableAction : copy.failed); return; }
      const fileVersionId: string = result.data.file_version_id;
      setSourceFile(null);
      setSourceFileInputKey((key) => key + 1);
      setP6Summary(summary);
      if (imported.issues.length === 0 && await postDraft({ programme_id: target.programme_id, ...draftBase, source_file_version_id: fileVersionId, activities: imported.activities })) {
        await refresh();
        setActivityImportIssues([]);
        setCashFlowDrafts({}); setCashFlowErrors({});
        setDraftNeedsSave(false);
        clearDirty("programme:draft");
        setMessage(readMessage);
        return;
      }
      setProgrammeId(target.programme_id);
      setSourceId(fileVersionId);
      showForCorrection();
      setMessage(`${readMessage} ${copy.csvReviewIssues}`);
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

  const locked = workspace.programme_status === "BaselineLocked";
  const step = locked ? 4 : latest?.status === "Submitted" ? 3 : 1;
  const steps = [copy.stepUpload, copy.stepSubmit, copy.stepApprove, copy.stepWeekly];
  const criticalCount = latest ? latest.activities.filter((activity) => activity.critical_path).length : 0;
  const needsFix = new Set(activityImportIssues.map((issue) => issue.row - 2));
  const showDraft = workspace.capabilities.can_submit && (latest?.status === "Draft" || !latest || latest.status === "Rejected");
  const showWeekly = workspace.capabilities.can_report && locked;
  const messageBox = (area: "draft" | "review" | "weekly") => message && messageArea === area ? <Alert role="status"><AlertDescription>{message}</AlertDescription></Alert> : null;
  const editing = editingIndex !== null ? activities[editingIndex] : undefined;
  const signed = (value: number) => new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-US", { signDisplay: "exceptZero" }).format(value);

  return (
    <div lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="flex flex-col gap-6">
      {hasUnsavedChanges ? <Alert role="status"><AlertDescription>{copy.unsavedChanges}</AlertDescription></Alert> : null}

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <CardTitle>{copy.stepsTitle}</CardTitle>
            <Badge variant={locked ? "default" : "outline"}>{locked ? copy.locked : copy.pending}</Badge>
          </div>
          {contractState ? <CardDescription>{copy.contract}: <bdi dir="auto">{contractState}</bdi></CardDescription> : null}
        </CardHeader>
        <CardContent className="grid gap-5">
          <ol className="grid gap-3 sm:grid-cols-4">
            {steps.map((label, index) => {
              const number = index + 1;
              const state = number < step ? copy.stepDone : number === step ? copy.stepNow : copy.stepNext;
              return (
                <li key={label} className={`grid gap-1 rounded-md border p-3 ${number === step ? "border-foreground" : number < step ? "bg-muted/40" : ""}`}>
                  <span className="text-muted-foreground text-xs">{formatNumber(number)} · {state}</span>
                  <span className="text-sm font-medium">{label}</span>
                </li>
              );
            })}
          </ol>
          <dl className="grid gap-3 sm:grid-cols-4">
            <div className="grid gap-0.5"><dt className="text-muted-foreground text-xs">{copy.summaryLatest}</dt><dd className="flex flex-wrap items-center gap-2 text-sm font-medium">{latest ? <><span>{copy.version} <bdi dir="ltr">{formatNumber(latest.business_version)}</bdi></span><Badge variant="outline">{statusLabel(latest.status, copy)}</Badge></> : copy.noVersionYet}</dd></div>
            <div className="grid gap-0.5"><dt className="text-muted-foreground text-xs">{copy.summaryActivities}</dt><dd className="text-sm font-medium">{latest ? formatNumber(latest.activities.length) : "—"}</dd></div>
            <div className="grid gap-0.5"><dt className="text-muted-foreground text-xs">{copy.summaryCritical}</dt><dd className="text-sm font-medium">{latest ? formatNumber(criticalCount) : "—"}</dd></div>
            <div className="grid gap-0.5"><dt className="text-muted-foreground text-xs">{copy.summaryPlanned} / {copy.completionDate}</dt><dd className="text-sm font-medium"><bdi dir="ltr">{latest?.planned_completion_date ?? "—"}</bdi> / <bdi dir="ltr">{workspace.completion_date ?? "—"}</bdi></dd></div>
          </dl>
          {!workspace.completion_date || !workspace.completion_date_source_ref ? <Alert><AlertDescription>{copy.completionUnavailable}</AlertDescription></Alert> : null}
        </CardContent>
      </Card>

      {showDraft ? <Card>
        <CardHeader><CardTitle>{latest?.status === "Draft" ? `${copy.version} ${formatNumber(latest.business_version)} · ${copy.statusDraft}` : copy.emptyState}</CardTitle></CardHeader>
        <CardContent className="grid gap-6">
          <section className="grid gap-3">
            <div className="grid gap-1"><h3 className="font-medium">{copy.pickFileTitle}</h3><p className="text-muted-foreground text-sm">{copy.pickFileHint}</p></div>
            <form onSubmit={uploadSource} className="flex flex-wrap items-center gap-2">
              <FileDropInput key={sourceFileInputKey} id="programme-source" type="file" accept=".csv,text/csv,.xer,.xml" disabled={working} onChange={(event) => { markDirty("programme:draft"); setSourceFile(event.target.files?.[0] ?? null); }} />
              <Button type="submit" disabled={working || !sourceFile}>{working ? copy.working : copy.readFile}</Button>
            </form>
            {sourceId ? <p className="text-muted-foreground text-xs">{copy.sourceFile}: <ShortRef id={sourceId} /></p> : <p className="text-muted-foreground text-xs">{copy.noAttachedFile}</p>}
            {latest?.status === "Draft" && latest.source_file_version_id ? <ProgrammeSourcePreview contractId={contractId} programmeId={latest.programme_id} version={latest.business_version} fileVersionId={latest.source_file_version_id} locale={locale} activitiesView={<ProgrammeView activities={latest.activities} copy={copy} formatNumber={formatNumber} locale={locale} completionDate={workspace.completion_date} />} /> : null}
            {p6Summary ? <P6Checks summary={p6Summary} copy={copy} formatNumber={formatNumber} /> : null}
          </section>

          <form onSubmit={saveDraft}><fieldset disabled={working} className="grid gap-6">
            <section className="grid gap-3">
              <div className="flex flex-wrap items-end justify-between gap-2">
                <div className="grid gap-1"><h3 className="font-medium">{copy.activitiesTitle}</h3><p className="text-muted-foreground text-sm">{copy.activitiesHint}</p></div>
                <Button type="button" variant="outline" size="sm" onClick={() => { const next = activities.length; addActivity(); if (next < PROGRAMME_CSV_MAX_ACTIVITIES) setEditingIndex(next); }} disabled={activities.length >= PROGRAMME_CSV_MAX_ACTIVITIES}>{copy.addActivity}</Button>
              </div>
              <ActivityTable activities={activities} copy={copy} formatNumber={formatNumber} needsFix={needsFix} onEdit={setEditingIndex} />
              {activities.some((activity) => activity.planned_start && activity.planned_end) ? <details><summary className="cursor-pointer text-sm font-medium">{copy.ganttShow}</summary><div className="mt-2"><ProgrammeGantt activities={activities} locale={locale} completionDate={workspace.completion_date} /></div></details> : null}
              {activities.length >= PROGRAMME_CSV_MAX_ACTIVITIES ? <p className="text-muted-foreground text-sm" role="status">{copy.activityLimitReached}</p> : null}
              {activityImportIssues.length ? <Alert role="alert"><AlertDescription>{copy.csvIssuesTitle}<ul className="mt-2 list-disc ps-5">{activityImportIssues.map((issue) => <li key={`${issue.row}:${issue.field}`}><bdi dir="ltr">{copy.csvRow} {issue.row} · {issue.field}</bdi>: {copy.csvFieldInvalid}</li>)}</ul></AlertDescription></Alert> : null}
            </section>

            <section className="grid gap-3">
              <div className="grid gap-1"><h3 className="font-medium">{copy.saveTitle}</h3><p className="text-muted-foreground text-sm">{copy.saveHint}</p></div>
              <div className="grid max-w-xs gap-2"><Label htmlFor="planned-completion">{copy.plannedCompletion}</Label><Input id="planned-completion" type="date" required value={plannedDate} onChange={(event) => { markDirty("programme:draft"); setDraftNeedsSave(true); setPlannedDate(event.target.value); }} /></div>
              {activities.length > PROGRAMME_CSV_MAX_ACTIVITIES ? <Alert role="alert"><AlertDescription>{copy.activityLimitExceeded}</AlertDescription></Alert> : activityValidationMessage ? <Alert role="alert"><AlertDescription>{activityValidationMessage}</AlertDescription></Alert> : null}
              <div className="flex flex-wrap gap-2">
                <Button type="submit" variant={latest?.status === "Draft" && !draftNeedsSave ? "outline" : "default"} disabled={working || hasCashFlowErrors || activities.length > PROGRAMME_CSV_MAX_ACTIVITIES}>{working ? copy.working : copy.draft}</Button>
                {latest?.status === "Draft" ? <Button type="button" onClick={submitProgramme} disabled={working || !sourceId || hasCashFlowErrors || activities.length > PROGRAMME_CSV_MAX_ACTIVITIES || draftNeedsSave || Boolean(sourceFile) || activityImportIssues.length > 0}>{copy.submit}</Button> : null}
              </div>
              {latest?.status === "Draft" && !sourceId ? <p className="text-muted-foreground text-sm">{copy.submitNeedsFile}</p> : latest?.status === "Draft" && draftNeedsSave ? <p className="text-muted-foreground text-sm">{copy.submitNeedsSave}</p> : null}
              {messageBox("draft")}
            </section>
          </fieldset></form>
        </CardContent>
      </Card> : null}

      <Dialog open={editing !== undefined} onOpenChange={(open) => { if (!open) setEditingIndex(null); }}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader><DialogTitle>{editing?.activity_id ? copy.activityDialogTitle.replace("{id}", editing.activity_id) : copy.newActivity}</DialogTitle></DialogHeader>
          {editing !== undefined && editingIndex !== null ? <ActivityFields index={editingIndex} activity={editing} copy={copy} updateActivity={updateActivity} cashFlowValue={cashFlowDrafts[editingIndex] ?? JSON.stringify(editing.cash_flow, null, 2)} cashFlowError={cashFlowErrors[editingIndex]} onCashFlowChange={(value) => { const index = editingIndex; markDirty("programme:draft"); setDraftNeedsSave(true); setCashFlowDrafts((drafts) => ({ ...drafts, [index]: value })); try { const parsed: unknown = JSON.parse(value); if (isCashFlow(parsed)) { updateActivity(index, "cash_flow", parsed); setCashFlowErrors((errors) => { const next = { ...errors }; delete next[index]; return next; }); } else { setCashFlowErrors((errors) => ({ ...errors, [index]: copy.cashFlowInvalid })); } } catch { setCashFlowErrors((errors) => ({ ...errors, [index]: copy.cashFlowInvalid })); } }} /> : null}
          <DialogFooter className="gap-2 sm:justify-between">
            <Button type="button" variant="outline" disabled={activities.length === 1 || editingIndex === null} onClick={() => { if (editingIndex !== null) removeActivity(editingIndex); setEditingIndex(null); }}>{copy.removeActivity}</Button>
            <Button type="button" onClick={() => setEditingIndex(null)}>{copy.close}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {canReview && latest ? <Card><CardHeader><CardTitle>{copy.reviewTitle} · {copy.version} <bdi dir="ltr">{formatNumber(latest.business_version)}</bdi></CardTitle><CardDescription>{copy.reviewHint}</CardDescription></CardHeader><CardContent><form onSubmit={submitReview} className="grid gap-4">
        <div className="flex flex-wrap gap-2"><Button type="button" variant={reviewDecision === "approve" ? "default" : "outline"} disabled={!workspace.completion_date || !workspace.completion_date_source_ref} onClick={() => { markDirty("programme:review"); setReviewDecision("approve"); }}>{copy.approve}</Button><Button type="button" variant={reviewDecision === "reject" ? "default" : "outline"} onClick={() => { markDirty("programme:review"); setReviewDecision("reject"); }}>{copy.reject}</Button></div>
        {reviewDecision === "approve" && workspace.completion_date && latest.planned_completion_date !== workspace.completion_date ? <Alert><AlertDescription>{copy.dateMismatchWarning.replace("{planned}", latest.planned_completion_date).replace("{contract}", workspace.completion_date)}</AlertDescription></Alert> : null}
        <div className="grid gap-2"><Label htmlFor="review-reason">{copy.reason}</Label><Textarea id="review-reason" dir="auto" value={reason} onChange={(event) => { markDirty("programme:review"); setReason(event.target.value); }} required={reviewDecision === "reject" || override} /></div>
        {workspace.capabilities.can_override_date ? <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={override} onChange={(event) => { markDirty("programme:review"); setOverride(event.target.checked); }} />{copy.override}</label> : null}
        <div><Button type="submit" disabled={working || (reviewDecision === "approve" && (!workspace.completion_date || !workspace.completion_date_source_ref))}>{working ? copy.working : reviewDecision === "approve" ? copy.approve : copy.reject}</Button></div>
        {messageBox("review")}
      </form></CardContent></Card> : null}

      {showWeekly ? <Card><CardHeader><CardTitle>{copy.progressTitle}</CardTitle><CardDescription>{copy.baseline}: <bdi dir="ltr">{baselineVersion ? `v${baselineVersion}` : "—"}</bdi></CardDescription></CardHeader><CardContent><form onSubmit={submitWeekly} className="grid gap-4">
        <div className="grid max-w-xs gap-2"><Label htmlFor="week-ending">{copy.weekEnding}</Label><Input id="week-ending" type="date" required value={weekEnding} onChange={(event) => { weeklyCommandIds.current = {}; markDirty("programme:weekly"); setWeekEnding(event.target.value); setCorrectionId(""); setCorrectionReason(""); }} /></div>
        {baselineRevision ? <fieldset className="grid gap-2"><legend className="mb-2 text-sm font-medium">{copy.actuals}</legend>{baselineRevision.activities.map((activity, index) => {
          const actual = actualDrafts[index];
          if (!actual || actual.activity_id !== activity.activity_id) return null;
          return <div key={activity.activity_id} className={`grid gap-3 rounded-md border p-3 ${actual.included ? "" : "bg-muted/20"}`}>
            <label className="flex flex-wrap items-center gap-2 text-sm"><input type="checkbox" checked={actual.included} onChange={(event) => updateActualDraft(index, { included: event.target.checked })} aria-label={copy.includeActivity} /><bdi className="font-medium" dir="auto">{activity.activity_id}</bdi><span className="text-muted-foreground">· <bdi dir="auto">{activity.discipline}</bdi> · <bdi dir="ltr">{activity.planned_start} → {activity.planned_end}</bdi></span>{activity.critical_path ? <Badge variant="outline">{copy.critical}</Badge> : null}</label>
            {actual.included ? <div className="grid gap-3 sm:grid-cols-3">
              <div className="grid gap-2"><Label htmlFor={`actual-percent-${index}`}>{copy.percentComplete}</Label><Input id={`actual-percent-${index}`} type="number" min="0" max="100" step="any" required value={actual.percent_complete} onChange={(event) => updateActualDraft(index, { percent_complete: event.target.value })} /></div>
              <div className="grid gap-2"><Label htmlFor={`actual-start-${index}`}>{copy.actualStart}</Label><Input id={`actual-start-${index}`} type="date" value={actual.actual_start} onChange={(event) => updateActualDraft(index, { actual_start: event.target.value })} /></div>
              <div className="grid gap-2"><Label htmlFor={`actual-end-${index}`}>{copy.actualEnd}</Label><Input id={`actual-end-${index}`} type="date" value={actual.actual_end} onChange={(event) => updateActualDraft(index, { actual_end: event.target.value })} /></div>
            </div> : null}
          </div>;
        })}</fieldset> : <p className="text-muted-foreground text-sm">{copy.noBaselineActivities}</p>}
        {correctionCandidates.length > 0 ? <div className="grid gap-2"><Label htmlFor="correction-id">{copy.correctionOf}</Label><select id="correction-id" className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm" dir="ltr" value={correctionId} onChange={(event) => { weeklyCommandIds.current = {}; markDirty("programme:weekly"); setCorrectionId(event.target.value); if (!event.target.value) setCorrectionReason(""); }}><option value="">{copy.newReport}</option>{correctionCandidates.map((report) => <option key={report.report_id} value={report.report_id}>{report.week_ending} · {formatDateTime(report.recorded_at)}</option>)}</select><p className="text-muted-foreground text-xs">{copy.chooseCorrection}</p></div> : null}
        {correctionId ? <div className="grid gap-2"><Label htmlFor="correction-reason">{copy.correctionReason}</Label><Input id="correction-reason" dir="auto" value={correctionReason} onChange={(event) => { weeklyCommandIds.current = {}; markDirty("programme:weekly"); setCorrectionReason(event.target.value); }} required /></div> : null}
        <div><Button type="submit" disabled={working || !baselineRevision || baselineRevision.activities.length === 0}>{working ? copy.working : copy.report}</Button></div>
        {messageBox("weekly")}
      </form></CardContent></Card> : null}

      {workspace.revisions.length > 0 ? <Card><CardHeader><CardTitle>{copy.revisions}</CardTitle><CardDescription>{formatNumber(workspace.revisions.length)} {copy.revisionCount}</CardDescription></CardHeader><CardContent className="grid gap-3">
        {[...workspace.revisions].reverse().map((revision) => <article id={`programme-revision-${revision.revision_id}`} key={revision.revision_id} className="grid scroll-mt-6 gap-2 rounded-md border p-3">
          <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-medium">{copy.version} <bdi dir="ltr">{formatNumber(revision.business_version)}</bdi></h3><Badge variant={revision.status === "Approved" ? "default" : "outline"}>{statusLabel(revision.status, copy)}</Badge></div>
          <p className="text-muted-foreground text-sm">{copy.plannedDate}: <bdi dir="ltr">{revision.planned_completion_date}</bdi> · {formatNumber(revision.activities.length)} {copy.activities} · {copy.recorded} <time dateTime={revision.submitted_at ?? revision.created_at} dir="auto">{formatDateTime(revision.submitted_at ?? revision.created_at)}</time></p>
          {revision.source_file_version_id ? <ProgrammeSourcePreview contractId={contractId} programmeId={revision.programme_id} version={revision.business_version} fileVersionId={revision.source_file_version_id} locale={locale} activitiesView={<ProgrammeView activities={revision.activities} copy={copy} formatNumber={formatNumber} locale={locale} completionDate={workspace.completion_date} />} /> : null}
          {revision.activities.length && !revision.source_file_version_id ? <details><summary className="cursor-pointer text-sm font-medium">{copy.showActivities.replace("{count}", formatNumber(revision.activities.length))}</summary><div className="mt-2"><ProgrammeView activities={revision.activities} copy={copy} formatNumber={formatNumber} locale={locale} completionDate={workspace.completion_date} /></div></details> : null}
        </article>)}
      </CardContent></Card> : null}

      {workspace.reviews.length > 0 ? <Card><CardHeader><CardTitle>{copy.reviews}</CardTitle></CardHeader><CardContent className="grid gap-3">{[...workspace.reviews].reverse().map((review) => <article key={review.event_id} className="grid gap-1 rounded-md border p-3 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-2"><span className="flex items-center gap-2"><Badge variant="outline">{statusLabel(review.decision, copy)}</Badge><span>{copy.version} <bdi dir="ltr">{formatNumber(review.business_version)}</bdi></span></span><time className="text-muted-foreground text-xs" dateTime={review.recorded_at} dir="auto">{formatDateTime(review.recorded_at)}</time></div>
        {review.reason ? <p><bdi dir="auto">{review.reason}</bdi></p> : null}
        {review.resident_engineer_override ? <p className="text-muted-foreground text-xs">{copy.override}</p> : null}
      </article>)}</CardContent></Card> : null}

      {workspace.weekly_reports.length > 0 ? <Card><CardHeader><CardTitle>{copy.reports}</CardTitle><CardDescription>{copy.baseline}: <bdi dir="ltr">{baselineVersion ? `v${baselineVersion}` : "—"}</bdi></CardDescription></CardHeader><CardContent className="grid gap-3">{[...workspace.weekly_reports].reverse().map((report) => <article id={`weekly-report-${report.report_id}`} key={report.report_id} className="grid scroll-mt-6 gap-2 rounded-md border p-3 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-2"><span className="font-medium">{copy.weekEnding} <bdi dir="ltr">{report.week_ending}</bdi></span><time className="text-muted-foreground text-xs" dateTime={report.recorded_at} dir="auto">{formatDateTime(report.recorded_at)}</time></div>
        {supersededReportIds.has(report.report_id) ? <p className="text-muted-foreground text-xs">{copy.supersededByCorrection}</p> : null}
        {report.correction_of_report_id ? <p className="text-muted-foreground text-xs">{copy.correctionReason}: <bdi dir="auto">{report.correction_reason}</bdi></p> : null}
        <Table>
          <TableHeader><TableRow><TableHead>{copy.activityId}</TableHead><TableHead>{copy.plannedStart} → {copy.plannedEnd}</TableHead><TableHead>{copy.actualDates}</TableHead><TableHead className="text-end">{copy.percentComplete}</TableHead></TableRow></TableHeader>
          <TableBody>{report.actuals.map((actual) => {
            const planned = activitiesByProgrammeRevision.get(`${report.baseline.programme_id}:${report.baseline.business_version}`)?.get(actual.activity_id);
            const comparison = report.schedule_comparison?.find((item) => item.activity_id === actual.activity_id);
            return <TableRow key={actual.activity_id}>
              <TableCell><bdi dir="auto">{actual.activity_id}</bdi>{comparison?.critical_activity_delayed ? <span className="text-destructive ms-2 text-xs font-medium">{copy.delayedCriticalActivity}</span> : null}</TableCell>
              <TableCell><bdi dir="ltr">{planned?.planned_start ?? "—"} → {planned?.planned_end ?? "—"}</bdi></TableCell>
              <TableCell><bdi dir="ltr">{actual.actual_start ?? "—"} → {actual.actual_end ?? "—"}</bdi>{comparison?.end_variance_calendar_days ? <span className="text-muted-foreground ms-2 text-xs" title={copy.endVariance}><bdi dir="ltr">{signed(comparison.end_variance_calendar_days)}</bdi></span> : null}</TableCell>
              <TableCell className="text-end">{new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-US", { maximumFractionDigits: 1 }).format(actual.percent_complete)}%</TableCell>
            </TableRow>;
          })}</TableBody>
        </Table>
      </article>)}</CardContent></Card> : null}
    </div>
  );
}

function ProgrammeView({ activities, copy, formatNumber, locale, completionDate }: { activities: Activity[]; copy: (typeof programmeCopy)[Locale]; formatNumber: (value: number) => string; locale: Locale; completionDate: string | null }) {
  return (
    <div className="grid gap-2">
      <ProgrammeGantt activities={activities} locale={locale} completionDate={completionDate} />
      <details><summary className="cursor-pointer text-sm font-medium">{copy.showTable}</summary><div className="mt-2"><ActivityTable activities={activities} copy={copy} formatNumber={formatNumber} /></div></details>
    </div>
  );
}

function ActivityTable({ activities, copy, formatNumber, needsFix, onEdit }: { activities: Activity[]; copy: (typeof programmeCopy)[Locale]; formatNumber: (value: number) => string; needsFix?: Set<number>; onEdit?: (index: number) => void }) {
  return (
    <div className="max-h-[28rem] overflow-auto rounded-md border">
      <Table>
        <TableHeader className="bg-background sticky top-0"><TableRow><TableHead>{copy.activityId}</TableHead><TableHead>{copy.discipline}</TableHead><TableHead>{copy.plannedStart}</TableHead><TableHead>{copy.plannedEnd}</TableHead><TableHead className="text-end">{copy.durationDays}</TableHead><TableHead />{onEdit ? <TableHead /> : null}</TableRow></TableHeader>
        <TableBody>
          {activities.map((activity, index) => (
            <TableRow key={`${index}-${activity.activity_id}`} className={needsFix?.has(index) ? "bg-destructive/5" : undefined}>
              <TableCell className="font-medium"><bdi dir="auto">{activity.activity_id || "—"}</bdi></TableCell>
              <TableCell><bdi dir="auto">{activity.discipline || "—"}</bdi></TableCell>
              <TableCell><bdi dir="ltr">{activity.planned_start || "—"}</bdi></TableCell>
              <TableCell><bdi dir="ltr">{activity.planned_end || "—"}</bdi></TableCell>
              <TableCell className="text-end">{activity.duration_days === null ? "—" : formatNumber(activity.duration_days)}</TableCell>
              <TableCell><span className="flex flex-wrap gap-1">{activity.critical_path ? <Badge variant="outline">{copy.critical}</Badge> : null}{activity.milestone_ref ? <Badge variant="outline">{copy.milestone}</Badge> : null}{needsFix?.has(index) ? <Badge variant="destructive">{copy.needsFix}</Badge> : null}</span></TableCell>
              {onEdit ? <TableCell className="text-end"><Button type="button" size="sm" variant="ghost" onClick={() => onEdit(index)}>{copy.edit}</Button></TableCell> : null}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function ActivityFields({ index, activity, copy, updateActivity, cashFlowValue, cashFlowError, onCashFlowChange }: { index: number; activity: Activity; copy: (typeof programmeCopy)[Locale]; updateActivity: <K extends keyof Activity>(index: number, key: K, value: Activity[K]) => void; cashFlowValue: string; cashFlowError?: string; onCashFlowChange: (value: string) => void }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field id={`activity-${index}-id`} label={copy.activityId} required value={activity.activity_id} onChange={(value) => updateActivity(index, "activity_id", value)} />
      <Field id={`activity-${index}-discipline`} label={copy.discipline} required value={activity.discipline} onChange={(value) => updateActivity(index, "discipline", value)} />
      <Field id={`activity-${index}-planned-start`} label={copy.plannedStart} required type="date" value={activity.planned_start} onChange={(value) => updateActivity(index, "planned_start", value)} />
      <Field id={`activity-${index}-planned-end`} label={copy.plannedEnd} required type="date" value={activity.planned_end} onChange={(value) => updateActivity(index, "planned_end", value)} />
      <Field id={`activity-${index}-duration`} label={copy.durationDays} type="number" value={activity.duration_days === null ? "" : String(activity.duration_days)} onChange={(value) => updateActivity(index, "duration_days", value.trim() === "" ? null : Number(value))} />
      <Field id={`activity-${index}-calendar`} label={copy.calendar} value={activity.calendar_ref ?? ""} onChange={(value) => updateActivity(index, "calendar_ref", value || null)} />
      <Field id={`activity-${index}-predecessors`} label={copy.predecessorIds} value={activity.predecessors.join(", ")} onChange={(value) => updateActivity(index, "predecessors", value.split(",").map((part) => part.trim()).filter(Boolean))} />
      <Field id={`activity-${index}-resources`} label={copy.resources} value={activity.resources.join(", ")} onChange={(value) => updateActivity(index, "resources", value.split(",").map((part) => part.trim()).filter(Boolean))} />
      <Field id={`activity-${index}-milestone`} label={copy.milestoneReference} value={activity.milestone_ref ?? ""} onChange={(value) => updateActivity(index, "milestone_ref", value || null)} />
      <label className="flex items-center gap-2 self-end text-sm"><input type="checkbox" checked={activity.critical_path} onChange={(event) => updateActivity(index, "critical_path", event.target.checked)} />{copy.criticalPathActivity}</label>
      <details className="sm:col-span-2">
        <summary className="cursor-pointer text-sm font-medium">{copy.cashFlow}</summary>
        <div className="mt-2 grid gap-2">
          <Textarea id={`activity-${index}-cash-flow`} dir="ltr" className="min-h-20 font-mono" value={cashFlowValue} aria-invalid={Boolean(cashFlowError)} aria-describedby={cashFlowError ? `activity-${index}-cash-flow-error` : undefined} onChange={(event) => onCashFlowChange(event.target.value)} />
          {cashFlowError ? <p id={`activity-${index}-cash-flow-error`} className="text-destructive text-sm" role="alert">{cashFlowError}</p> : null}
        </div>
      </details>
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

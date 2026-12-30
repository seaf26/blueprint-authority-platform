"use client";

import type { FormEvent } from "react";
import { useEffect, useId, useState } from "react";

import Link from "next/link";
import { useSearchParams } from "next/navigation";

import { FileDropInput } from "@/components/file-drop-input";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { VoiceTextarea } from "@/components/voice-textarea";
import { markAgentFormSent, useAgentFill } from "@/lib/agent-fill";
import { fillText } from "@/lib/company/equipment";
import { hoursCopy } from "@/lib/company/equipment-hours";
import { dayEntries } from "@/lib/company/equipment-use.mjs";
import { useUnsavedDashboardNavigation } from "@/lib/hooks/use-unsaved-dashboard-navigation";
import { type DashboardLocale, dashboardMessages, interpolate } from "@/lib/i18n/dashboard-locale";
import { formatProjectDateTime, projectDateInputValue } from "@/lib/i18n/project-date";
import { phoneIsOffline, queueOutboxItem } from "@/lib/offline/client";
import {
  cleanSheet,
  type DailyReportSheet,
  dailyReportSheetCopy,
  emptySheet,
  isSheet,
  MAX_SHEET_ROWS,
  sheetHasContent,
} from "@/lib/site/daily-report-sheet";

import { ApprovedHeadcount } from "./approved-headcount";
import { AssistantReviewCard } from "./assistant-review-card";
import { DailyReportSheetFields } from "./daily-report-sheet-fields";
import { type DayRows, MachineDayFields, useDayMachines } from "./machine-day-fields";
import { dailyReportAssistantCopy } from "./site-assistant-copy";
import { type DailyReportAssistantDraft, SiteDailyReportAssistant } from "./site-daily-report-assistant";
import { SiteEvidencePreview } from "./site-evidence-preview";
import { isOfflineError } from "./site-inspection-offline.mjs";
import { dailyReportOutboxItem } from "./site-offline-items.mjs";
import { siteOutboxCopy } from "./site-outbox-copy";
import {
  MAX_VOICE_NOTES,
  type PendingVoiceNote,
  SiteVoiceNoteRecorder,
  saveSiteVoiceNotes,
  siteVoiceNoteCopy,
} from "./site-voice-notes";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const values = (value: string) =>
  value
    .split("\n")
    .map((item) => item.trim())
    .filter(Boolean);
const isStringArray = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === "string");
const textCell = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : null);
const countCell = (value: unknown) => (Number.isSafeInteger(value) ? (value as number) : null);
const numberCell = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : null);

type Submission = { reportId: string; reportDate: string; submittedAt: string; businessVersion: number };
type Draft = { ref: { recordId: string; businessVersion: number }; reportDate: string; projectId: string };

function formatSubmittedAt(locale: DashboardLocale, timeZone: string) {
  return formatProjectDateTime(new Date().toISOString(), locale, timeZone);
}

export function DailyProgressReportForm({
  locale,
  timeZone,
  initialReportDate,
}: {
  locale: DashboardLocale;
  timeZone: string;
  initialReportDate: string;
}) {
  const search = useSearchParams();
  const contractId = search.get("contractId") ?? "";
  const projectId = search.get("projectId") ?? "";
  const copy = dashboardMessages[locale].siteDailyProgressReport;
  const sheetCopy = dailyReportSheetCopy[locale];
  const previewCopy = dashboardMessages[locale].siteInspection;
  const draftsHeadingId = useId();
  const navigation = useUnsavedDashboardNavigation(copy.leaveUnsavedConfirm);
  const [reportDate, setReportDate] = useState(initialReportDate);
  const [weather, setWeather] = useState("");
  const [labourCount, setLabourCount] = useState("");
  const [equipment, setEquipment] = useState("");
  const [completedActivities, setCompletedActivities] = useState("");
  const [ongoingActivities, setOngoingActivities] = useState("");
  const [issues, setIssues] = useState("");
  const [delays, setDelays] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [reportId, setReportId] = useState("");
  const [uploadCommandId, setUploadCommandId] = useState("");
  const [submitCommandId, setSubmitCommandId] = useState("");
  const [photoFileVersionIds, setPhotoFileVersionIds] = useState<string[]>([]);
  const [history, setHistory] = useState<Submission[]>([]);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [draftLoadAttempt, setDraftLoadAttempt] = useState(0);
  const [draftLoadStatus, setDraftLoadStatus] = useState<"loading" | "ready" | "unavailable">("loading");
  const [correctionReason, setCorrectionReason] = useState("");
  const [correctionPhoto, setCorrectionPhoto] = useState<File | null>(null);
  const [correctionReportId, setCorrectionReportId] = useState("");
  const [correctionUploadCommandId, setCorrectionUploadCommandId] = useState("");
  const [correctionCommandId, setCorrectionCommandId] = useState("");
  const [correctionPhotoFileVersionIds, setCorrectionPhotoFileVersionIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [voiceNotes, setVoiceNotes] = useState<PendingVoiceNote[]>([]);
  const [sheet, setSheet] = useState<DailyReportSheet>(emptySheet);
  // Saved sheet version per report id: the issued report and each correction keep their own sheet.
  const [sheetVersions, setSheetVersions] = useState<Record<string, number>>({});
  // Spec 375: hours, fuel and operator of each machine, saved beside the report for the contractor's own company.
  const dayMachines = useDayMachines(UUID.test(contractId) ? contractId : "", reportDate);
  const [dayRows, setDayRows] = useState<DayRows>({});
  const [hoursVersions, setHoursVersions] = useState<Record<string, number>>({});
  // Spec 350 (owner 11 Dec 2026): with the assistant on, the full form sits behind "Fill in by hand", as on the IR form.
  const [assistantOn, setAssistantOn] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const [assistantObservations, setAssistantObservations] = useState<string[] | null>(null);
  const assistantCopy = dailyReportAssistantCopy[locale];
  const csrf =
    typeof document === "undefined" ? "" : (document.cookie.match(/(?:^|; )blueprint-csrf=([^;]+)/)?.[1] ?? "");
  const locked = Boolean(history.length) || Boolean(submitCommandId);
  const manualHidden = assistantOn && !manualOpen && !locked;
  const showReview = manualHidden && assistantObservations !== null;
  // Spec 357: the agent panel fills this form; the person checks the review card and presses Send.
  useAgentFill("daily-report", contractId || null, draftLoadStatus === "ready" && assistantOn, (fill) => {
    if (fill.photo) takeAssistantPhoto(fill.photo);
    applyAssistantDraft(fill.draft as DailyReportAssistantDraft, fill.observations);
    window.setTimeout(
      () => document.querySelector("[data-testid=site-dr-review]")?.scrollIntoView({ block: "center" }),
      300,
    );
  });

  useEffect(() => {
    setReportDate(projectDateInputValue(timeZone));
  }, [timeZone]);

  useEffect(() => {
    // The Retry button increments draftLoadAttempt; reading it here makes each retry re-run this fetch.
    void draftLoadAttempt;
    if (!UUID.test(contractId)) {
      setDraftLoadStatus("unavailable");
      return;
    }
    let active = true;
    setDrafts([]);
    setDraftLoadStatus("loading");
    fetch(`/api/contracts/${encodeURIComponent(contractId)}/daily-reports/drafts`, { cache: "no-store" })
      .then(async (response) => (response.ok ? response.json() : null))
      .then((result) => {
        if (!active) return;
        if (result?.status === "ready" && Array.isArray(result.items)) {
          setDrafts(result.items);
          setDraftLoadStatus("ready");
          return;
        }
        setDraftLoadStatus("unavailable");
      })
      .catch(() => {
        if (active) setDraftLoadStatus("unavailable");
      });
    return () => {
      active = false;
    };
  }, [contractId, draftLoadAttempt]);

  async function reopenDraft(draft: Draft) {
    if (busy || !UUID.test(draft.ref.recordId) || !UUID.test(draft.projectId)) return;
    setBusy(true);
    setMessage("");
    try {
      const query = new URLSearchParams({ projectId: draft.projectId, contractId });
      const response = await fetch(
        `/api/contracts/${encodeURIComponent(contractId)}/daily-reports/${encodeURIComponent(draft.ref.recordId)}?${query.toString()}`,
        { cache: "no-store" },
      );
      const result = await response.json().catch(() => null);
      const report = result?.report;
      const content = report?.content;
      if (
        !response.ok ||
        report?.state !== "draft" ||
        report?.ref?.recordId !== draft.ref.recordId ||
        typeof report.reportDate !== "string" ||
        !/^\d{4}-\d{2}-\d{2}$/.test(report.reportDate) ||
        !content ||
        typeof content !== "object" ||
        Array.isArray(content) ||
        typeof content.weather !== "string" ||
        (content.labourCount !== null && !Number.isSafeInteger(content.labourCount)) ||
        ![
          content.equipment,
          content.completedActivities,
          content.ongoingActivities,
          content.issues,
          content.delays,
        ].every(isStringArray) ||
        !Array.isArray(content.photoFileVersionIds) ||
        !content.photoFileVersionIds.every((id: unknown) => typeof id === "string" && UUID.test(id))
      ) {
        setMessage(copy.messages.draftUnavailable);
        return;
      }
      const sheetResponse = await fetch(
        `/api/contracts/${encodeURIComponent(contractId)}/daily-reports/${encodeURIComponent(draft.ref.recordId)}/sheet?${new URLSearchParams({ projectId: draft.projectId }).toString()}`,
        { cache: "no-store" },
      ).catch(() => null);
      const sheetResult = sheetResponse?.ok ? await sheetResponse.json().catch(() => null) : null;
      const savedSheet = sheetResult?.data?.sheet;
      setSheet(isSheet(savedSheet) ? savedSheet : emptySheet());
      setSheetVersions((current) => ({
        ...current,
        [draft.ref.recordId]: Number.isSafeInteger(sheetResult?.data?.sheetVersion) ? sheetResult.data.sheetVersion : 0,
      }));
      await restoreMachineHours(draft.ref.recordId);
      setReportId(draft.ref.recordId);
      setReportDate(report.reportDate);
      setWeather(typeof content.weather === "string" ? content.weather : "");
      setLabourCount(content.labourCount === null ? "" : String(content.labourCount));
      setEquipment(content.equipment.join("\n"));
      setCompletedActivities(content.completedActivities.join("\n"));
      setOngoingActivities(content.ongoingActivities.join("\n"));
      setIssues(content.issues.join("\n"));
      setDelays(content.delays.join("\n"));
      setPhoto(null);
      setPhotoFileVersionIds(content.photoFileVersionIds);
      setUploadCommandId("");
      setSubmitCommandId("");
      navigation.markDirty("site-daily-report-draft");
      setManualOpen(true);
      setMessage(copy.messages.draftRestored);
    } catch {
      setMessage(copy.messages.draftUnavailable);
    } finally {
      setBusy(false);
    }
  }

  /** Saves the paper-form details for a report id before that report is issued. Nothing to save → true. */
  async function saveSheet(forReportId: string): Promise<boolean> {
    const known = sheetVersions[forReportId] ?? 0;
    if (known === 0 && !sheetHasContent(sheet)) return true;
    try {
      const response = await fetch(
        `/api/contracts/${encodeURIComponent(contractId)}/daily-reports/${encodeURIComponent(forReportId)}/sheet`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
          body: JSON.stringify({ recordVersion: known, sheet: cleanSheet(sheet) }),
        },
      );
      const result = await response.json().catch(() => null);
      const version = result?.data?.recordVersion;
      if (response.ok && Number.isSafeInteger(version)) {
        setSheetVersions((current) => ({ ...current, [forReportId]: version }));
        return true;
      }
      setMessage(result?.code === "DAILY_REPORT_ISSUED" ? sheetCopy.sheetLocked : sheetCopy.sheetSaveFailed);
      return false;
    } catch (error) {
      // No signal: let the caller keep the report on the phone (spec 347).
      if (isOfflineError(error, navigator.onLine)) throw error;
      setMessage(sheetCopy.sheetSaveFailed);
      return false;
    }
  }

  async function restoreMachineHours(forReportId: string) {
    const response = await fetch(
      `/api/contracts/${encodeURIComponent(contractId)}/daily-reports/${encodeURIComponent(forReportId)}/machine-hours`,
      { cache: "no-store" },
    ).catch(() => null);
    const saved = response?.ok ? (await response.json().catch(() => null))?.data : null;
    const text = (value: unknown) => (value === null || value === undefined ? "" : String(value));
    const rows: DayRows = {};
    for (const machine of Array.isArray(saved?.machines) ? saved.machines : [])
      rows[machine.machineId] = {
        worked: text(machine.workedHours),
        idle: text(machine.idleHours),
        fuel: text(machine.fuelLitres),
        operator: text(machine.operatorName),
        note: text(machine.note),
      };
    setDayRows(rows);
    setHoursVersions((current) => ({
      ...current,
      [forReportId]: Number.isSafeInteger(saved?.recordVersion) ? saved.recordVersion : 0,
    }));
  }

  /** The machines someone filled in, or null after saying which figures cannot be right. */
  function checkedMachines() {
    const { machines, wrong } = dayEntries(dayRows, dayMachines.operators);
    if (wrong.length === 0) return machines;
    const names = dayMachines.machines
      .filter(({ id }) => wrong.includes(id))
      .map(({ name, code }) => `${name} ${code}`);
    setMessage(fillText(hoursCopy[locale].wrong, { machines: names.join(locale === "ar" ? "، " : ", ") }));
    return null;
  }

  /** Saves the machine hours for a report id before that report is issued. Nothing to save → true. */
  async function saveMachineHours(forReportId: string, machines: unknown[]): Promise<boolean> {
    const known = hoursVersions[forReportId] ?? 0;
    // A correction that empties every machine must still say so, or the figures before it would stay in force.
    const cleared = history.length > 0 && (hoursVersions[history[0].reportId] ?? 0) > 0;
    if (known === 0 && machines.length === 0 && !cleared) return true;
    try {
      const response = await fetch(
        `/api/contracts/${encodeURIComponent(contractId)}/daily-reports/${encodeURIComponent(forReportId)}/machine-hours`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
          body: JSON.stringify({ recordVersion: known, machines }),
        },
      );
      const result = await response.json().catch(() => null);
      const version = result?.data?.recordVersion;
      if (response.ok && Number.isSafeInteger(version)) {
        setHoursVersions((current) => ({ ...current, [forReportId]: version }));
        return true;
      }
      setMessage(hoursCopy[locale][result?.code === "REPORT_ISSUED" ? "locked" : "saveFailed"]);
      return false;
    } catch (error) {
      if (isOfflineError(error, navigator.onLine)) throw error;
      setMessage(hoursCopy[locale].saveFailed);
      return false;
    }
  }

  /** The names only, in the list the owner and the consultant read; a machine already written is not repeated. */
  function addMachinesToReport(names: string[]) {
    setEquipment((current) => {
      const lines = values(current);
      return [...lines, ...names.filter((name) => !lines.some((line) => line.includes(name)))].join("\n");
    });
    setSheet((current) => {
      const rows = current.equipment.filter((row) => Object.values(row).some((value) => value !== null));
      const missing = names.filter((name) => !rows.some((row) => row.name?.includes(name)));
      const added = missing.map((name) => ({ name, count: 1, location: null, notes: null }));
      return { ...current, equipment: [...rows, ...added].slice(0, MAX_SHEET_ROWS) };
    });
    navigation.markDirty("site-daily-report-draft");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!UUID.test(contractId)) return;
    const machines = checkedMachines();
    if (machines === null) return;
    setBusy(true);
    setMessage("");
    const nextReportId = reportId || crypto.randomUUID();
    const nextUploadCommandId = uploadCommandId || crypto.randomUUID();
    const nextSubmitCommandId = submitCommandId || crypto.randomUUID();
    setReportId(nextReportId);
    setUploadCommandId(nextUploadCommandId);
    setSubmitCommandId(nextSubmitCommandId);
    const command = {
      reportId: nextReportId,
      commandId: nextSubmitCommandId,
      reportDate,
      weather: weather.trim(),
      labourCount: labourCount.trim() === "" ? null : Number(labourCount),
      equipment: values(equipment),
      completedActivities: values(completedActivities),
      ongoingActivities: values(ongoingActivities),
      issues: values(issues),
      delays: values(delays),
    };
    // Spec 347 phase 3: with no signal the new report is kept on the phone, with the same ids, and sent later.
    const keepOnPhone = async () => {
      const knownSheet = sheetVersions[nextReportId] ?? 0;
      const kept = await queueOutboxItem(
        dailyReportOutboxItem({
          contractId,
          reportId: nextReportId,
          uploadKey: nextUploadCommandId,
          photo,
          photoFileVersionIds,
          voiceNotes,
          sheet:
            knownSheet === 0 && !sheetHasContent(sheet)
              ? null
              : { recordVersion: knownSheet, value: cleanSheet(sheet) },
          machineHours:
            machines.length === 0 && (hoursVersions[nextReportId] ?? 0) === 0
              ? null
              : { recordVersion: hoursVersions[nextReportId] ?? 0, machines },
          command,
          label: reportDate,
          now: new Date(),
        }),
      );
      setBusy(false);
      if (!kept) return setMessage(siteOutboxCopy[locale].couldNotKeep);
      // The kept report owns these ids now; a next report starts fresh.
      setReportId("");
      setUploadCommandId("");
      setSubmitCommandId("");
      setPhotoFileVersionIds([]);
      setVoiceNotes([]);
      setDayRows({});
      navigation.clearDirty("site-daily-report-draft");
      setMessage(siteOutboxCopy[locale].keptOnPhone);
    };
    if (navigator.onLine === false) {
      await keepOnPhone();
      return;
    }
    try {
      let nextPhotos = photoFileVersionIds;
      if (!nextPhotos.length && photo) {
        const body = new FormData();
        body.append("file", photo, photo.name);
        body.append("businessVersion", "1");
        const response = await fetch(
          `/api/contracts/${encodeURIComponent(contractId)}/daily-reports/${nextReportId}/photos`,
          {
            method: "POST",
            headers: { "X-CSRF-Token": csrf, "Idempotency-Key": nextUploadCommandId },
            body,
          },
        );
        const uploaded = await response.json().catch(() => null);
        if (!response.ok || !UUID.test(uploaded?.fileVersionId ?? "")) {
          setBusy(false);
          setMessage(copy.messages.photoUploadFailed);
          return;
        }
        nextPhotos = [uploaded.fileVersionId];
        setPhotoFileVersionIds(nextPhotos);
      }
      if (voiceNotes.length) {
        const savedNotes = await saveSiteVoiceNotes({
          contractId,
          recordType: "daily-report",
          recordId: nextReportId,
          notes: voiceNotes,
          csrf,
        });
        if (!savedNotes) {
          if (phoneIsOffline()) {
            await keepOnPhone();
            return;
          }
          setBusy(false);
          setMessage(siteVoiceNoteCopy[locale].uploadFailed);
          return;
        }
        setVoiceNotes(savedNotes);
      }
      if (!(await saveSheet(nextReportId)) || !(await saveMachineHours(nextReportId, machines))) {
        setBusy(false);
        return;
      }
      const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/daily-reports/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
        body: JSON.stringify({ ...command, photoFileVersionIds: nextPhotos }),
      });
      const result = await response.json().catch(() => null);
      setBusy(false);
      if (response.ok) {
        navigation.clearDirty("site-daily-report-draft");
        setHistory((current) => [
          { reportId: nextReportId, reportDate, submittedAt: formatSubmittedAt(locale, timeZone), businessVersion: 1 },
          ...current,
        ]);
        setMessage(copy.messages.submitSucceeded);
        markAgentFormSent({ form: "daily-report", contractId, label: "" });
        return;
      }
      if (result?.status === "incomplete" || Array.isArray(result?.missing)) {
        // The API persists an editable draft but does not persist the command
        // for this definitive validation response, so the user may fix facts.
        setSubmitCommandId("");
        const missing = Array.isArray(result?.missing)
          ? result.missing
              .map((field: unknown) => {
                const key = typeof field === "string" ? field : "";
                return copy.fields[key as keyof typeof copy.fields] ?? key;
              })
              .filter(Boolean)
              .join(", ")
          : copy.messages.requiredFacts;
        setMessage(interpolate(copy.messages.incomplete, { missing: missing || copy.messages.requiredFacts }));
        return;
      }
      setMessage(response.status === 409 ? copy.messages.submitConflict : copy.messages.submitFailed);
    } catch (error) {
      if (isOfflineError(error, navigator.onLine)) {
        await keepOnPhone();
        return;
      }
      setBusy(false);
      setMessage(copy.messages.submitInterrupted);
    }
  }

  async function revise() {
    const source = history[0];
    if (!source || !UUID.test(contractId)) return;
    if (!correctionReason.trim()) {
      setMessage(copy.messages.correctionReasonRequired);
      return;
    }
    const machines = checkedMachines();
    if (machines === null) return;
    setBusy(true);
    setMessage("");
    const nextReportId = correctionReportId || crypto.randomUUID();
    const nextUploadCommandId = correctionUploadCommandId || crypto.randomUUID();
    const nextCommandId = correctionCommandId || crypto.randomUUID();
    setCorrectionReportId(nextReportId);
    setCorrectionUploadCommandId(nextUploadCommandId);
    setCorrectionCommandId(nextCommandId);
    try {
      let nextPhotos = correctionPhotoFileVersionIds;
      if (!nextPhotos.length && correctionPhoto) {
        const body = new FormData();
        body.append("file", correctionPhoto, correctionPhoto.name);
        body.append("businessVersion", String(source.businessVersion + 1));
        const uploadedResponse = await fetch(
          `/api/contracts/${encodeURIComponent(contractId)}/daily-reports/${nextReportId}/photos`,
          {
            method: "POST",
            headers: { "X-CSRF-Token": csrf, "Idempotency-Key": nextUploadCommandId },
            body,
          },
        );
        const uploaded = await uploadedResponse.json().catch(() => null);
        if (!uploadedResponse.ok || !UUID.test(uploaded?.fileVersionId ?? "")) {
          setBusy(false);
          setMessage(copy.messages.correctionPhotoUploadFailed);
          return;
        }
        nextPhotos = [uploaded.fileVersionId];
        setCorrectionPhotoFileVersionIds(nextPhotos);
      }
      if (!(await saveSheet(nextReportId)) || !(await saveMachineHours(nextReportId, machines))) {
        setBusy(false);
        return;
      }
      const response = await fetch(
        `/api/contracts/${encodeURIComponent(contractId)}/daily-reports/${source.reportId}/revise`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
          body: JSON.stringify({
            reportId: nextReportId,
            commandId: nextCommandId,
            reportDate,
            weather: weather.trim(),
            labourCount: Number(labourCount),
            equipment: values(equipment),
            completedActivities: values(completedActivities),
            ongoingActivities: values(ongoingActivities),
            issues: values(issues),
            delays: values(delays),
            photoFileVersionIds: nextPhotos,
            correctionReason: correctionReason.trim(),
          }),
        },
      );
      const result = await response.json().catch(() => null);
      setBusy(false);
      if (response.ok) {
        const revisedId = result?.recordRef?.recordId;
        const revisedVersion = result?.recordRef?.businessVersion;
        if (UUID.test(revisedId ?? "") && Number.isSafeInteger(revisedVersion))
          setHistory((current) => [
            {
              reportId: revisedId,
              reportDate,
              submittedAt: formatSubmittedAt(locale, timeZone),
              businessVersion: revisedVersion,
            },
            ...current,
          ]);
        setCorrectionReason("");
        setCorrectionPhoto(null);
        setCorrectionReportId("");
        setCorrectionUploadCommandId("");
        setCorrectionCommandId("");
        setCorrectionPhotoFileVersionIds([]);
        navigation.clearDirty("site-daily-report-correction");
        setMessage(copy.messages.correctionSucceeded);
        return;
      }
      setMessage(response.status === 409 ? copy.messages.correctionConflict : copy.messages.correctionFailed);
    } catch {
      setBusy(false);
      setMessage(copy.messages.correctionInterrupted);
    }
  }

  /** Spec 350: the report as it stands, sent with each assistant request so hand-typed changes are kept. */
  function currentReport() {
    const clean = cleanSheet(sheet);
    const count = Number(labourCount);
    return {
      reportDate,
      weather: weather.trim() || null,
      labourCount: labourCount.trim() !== "" && Number.isSafeInteger(count) && count >= 0 ? count : null,
      equipment: values(equipment),
      completedActivities: values(completedActivities),
      ongoingActivities: values(ongoingActivities),
      issues: values(issues),
      delays: values(delays),
      // Rate-library and BOQ links stay on this phone: the assistant never chooses them.
      sheet: {
        ...clean,
        activities: clean.activities.map((row) =>
          Object.fromEntries(Object.entries(row).filter(([key]) => key !== "rateItemId" && key !== "itemCode")),
        ),
      },
    };
  }

  /** Spec 350: the assistant returns the whole report, already checked by the API; this only fills the form. */
  function applyAssistantDraft(draft: DailyReportAssistantDraft, observations: string[]) {
    setAssistantObservations(observations);
    if (draft.reportDate && !locked) setReportDate(draft.reportDate);
    setWeather(draft.weather ?? "");
    setLabourCount(draft.labourCount === null ? "" : String(draft.labourCount));
    setEquipment(draft.equipment.join("\n"));
    setCompletedActivities(draft.completedActivities.join("\n"));
    setOngoingActivities(draft.ongoingActivities.join("\n"));
    setIssues(draft.issues.join("\n"));
    setDelays(draft.delays.join("\n"));
    setSheet((current) => {
      // A row keeps its rate-library and BOQ links when the assistant keeps its wording.
      const links = new Map(current.activities.map((row) => [row.activity?.trim(), row]));
      const from = draft.sheet;
      return {
        weatherCondition: from.weatherCondition,
        temperature: textCell(from.temperature),
        humidity: textCell(from.humidity),
        notes: textCell(from.notes),
        activities: from.activities.map((row) => {
          const activity = textCell(row.activity);
          return {
            activity,
            location: textCell(row.location),
            hours: textCell(row.hours),
            quantityDone: numberCell(row.quantityDone),
            unit: textCell(row.unit),
            crews: countCell(row.crews),
            rateItemId: (activity && links.get(activity)?.rateItemId) || null,
            itemCode: (activity && links.get(activity)?.itemCode) || null,
          };
        }),
        materials: from.materials.map((row) => ({
          material: textCell(row.material),
          quantity: textCell(row.quantity),
          notes: textCell(row.notes),
        })),
        staff: from.staff.map((row) => ({ role: textCell(row.role), count: countCell(row.count) })),
        workers: from.workers.map((row) => ({
          trade: textCell(row.trade),
          count: countCell(row.count),
          notes: textCell(row.notes),
        })),
        equipment: from.equipment.map((row) => ({
          name: textCell(row.name),
          count: countCell(row.count),
          location: textCell(row.location),
          notes: textCell(row.notes),
        })),
      };
    });
    navigation.markDirty("site-daily-report-draft");
  }

  /** The talk is kept as one of the report's voice notes (owner 8 Dec 2026); a new talk replaces the last one. */
  function takeAssistantRecording(note: PendingVoiceNote, replaces: string | null) {
    setVoiceNotes((current) => {
      const kept = current.filter((candidate) => candidate.id !== replaces);
      for (const old of current) if (old.id === replaces) URL.revokeObjectURL(old.url);
      if (kept.length >= MAX_VOICE_NOTES) {
        URL.revokeObjectURL(note.url);
        return kept;
      }
      return [...kept, note];
    });
    navigation.markDirty("site-daily-report-draft");
  }

  function takeAssistantPhoto(file: File) {
    if (photoFileVersionIds.length && !window.confirm(copy.replaceDraftPhotographConfirm)) return;
    setPhoto(file);
    setUploadCommandId("");
    setPhotoFileVersionIds([]);
    navigation.markDirty("site-daily-report-draft");
  }

  // Tapping a review line opens the full form at that field.
  function editField(id: string) {
    setManualOpen(true);
    requestAnimationFrame(() => {
      const field = document.getElementById(id);
      field?.scrollIntoView({ block: "center" });
      field?.focus();
    });
  }

  if (!UUID.test(contractId))
    return (
      <Card>
        <CardHeader>
          <CardTitle>{copy.invalidScopeTitle}</CardTitle>
          <CardDescription>{copy.invalidScopeDetail}</CardDescription>
        </CardHeader>
      </Card>
    );
  const numbers = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB");
  const workerSummary = sheet.workers
    .filter((row) => row.trade?.trim())
    .map((row) => (row.count === null ? row.trade : `${row.trade} ${numbers.format(row.count)}`))
    .join(" · ");
  const reviewRows: { field: string; label: string; value: string; required?: boolean }[] = [
    {
      field: "site-dr-date",
      label: assistantCopy.rows.reportDate,
      value: reportDate
        ? new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", {
            weekday: "short",
            day: "numeric",
            month: "short",
            timeZone: "UTC",
          }).format(new Date(`${reportDate}T00:00:00Z`))
        : "",
      required: true,
    },
    {
      field: "site-dr-weather",
      label: assistantCopy.rows.weather,
      value: [weather.trim(), sheet.weatherCondition ? sheetCopy.weather[sheet.weatherCondition] : ""]
        .filter(Boolean)
        .join(" · "),
      required: true,
    },
    {
      field: "site-dr-labour",
      label: assistantCopy.rows.labour,
      value:
        labourCount.trim() === ""
          ? ""
          : [numbers.format(Number(labourCount)), workerSummary].filter(Boolean).join(" · "),
      required: true,
    },
    { field: "site-dr-equipment", label: assistantCopy.rows.equipment, value: values(equipment).join("\n") },
    { field: "site-dr-completed", label: assistantCopy.rows.completed, value: values(completedActivities).join("\n") },
    { field: "site-dr-ongoing", label: assistantCopy.rows.ongoing, value: values(ongoingActivities).join("\n") },
    { field: "site-dr-issues", label: assistantCopy.rows.issues, value: values(issues).join("\n") },
    { field: "site-dr-delays", label: assistantCopy.rows.delays, value: values(delays).join("\n") },
    {
      field: "site-dr-sheet",
      label: assistantCopy.rows.sheet,
      value: interpolate(assistantCopy.sheetSummary, {
        activities: numbers.format(sheet.activities.length),
        materials: numbers.format(sheet.materials.length),
        workers: numbers.format(sheet.workers.length),
        equipment: numbers.format(sheet.equipment.length),
      }),
    },
  ];

  return (
    <Card>
      <CardHeader>
        <CardTitle>{copy.title}</CardTitle>
        <CardDescription>{copy.description}</CardDescription>
      </CardHeader>
      <section className="flex flex-col gap-2 px-6 pb-4" aria-labelledby={draftsHeadingId}>
        <h3 id={draftsHeadingId} className="font-medium">
          {copy.draftsTitle}
        </h3>
        {draftLoadStatus === "loading" ? <p role="status">{copy.draftsLoading}</p> : null}
        {draftLoadStatus === "unavailable" ? (
          <div role="alert" className="flex flex-wrap items-center gap-3">
            <p className="text-sm text-muted-foreground">{copy.draftsUnavailable}</p>
            <Button type="button" variant="outline" onClick={() => setDraftLoadAttempt((attempt) => attempt + 1)}>
              {copy.retryDrafts}
            </Button>
          </div>
        ) : null}
        {draftLoadStatus === "ready" && drafts.length === 0 ? (
          <p role="status" className="text-sm text-muted-foreground">
            {copy.noDrafts}
          </p>
        ) : null}
        {draftLoadStatus === "ready"
          ? drafts.map((draft) => (
              <div className="flex flex-wrap items-center gap-3" key={draft.ref.recordId}>
                <span className="text-sm text-muted-foreground">{draft.reportDate}</span>
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy || Boolean(history.length) || navigation.hasUnsavedChanges}
                  onClick={() => void reopenDraft(draft)}
                >
                  {copy.reopenDraft}
                </Button>
              </div>
            ))
          : null}
      </section>
      {navigation.hasUnsavedChanges ? (
        <p role="status" className="px-6 text-sm text-muted-foreground">
          {copy.unsavedChanges}
        </p>
      ) : null}
      {!locked ? (
        <div className={assistantOn ? "px-6 pb-4" : undefined}>
          <SiteDailyReportAssistant
            contractId={contractId}
            locale={locale}
            csrf={csrf}
            photo={photo}
            disabled={busy}
            currentReport={currentReport}
            onPhoto={takeAssistantPhoto}
            onDraft={applyAssistantDraft}
            onAvailability={setAssistantOn}
            onFallback={() => setManualOpen(true)}
            onRecording={takeAssistantRecording}
          />
        </div>
      ) : null}
      <form
        className="flex flex-col gap-4 px-6 pb-6"
        onChange={() => navigation.markDirty("site-daily-report-draft")}
        onInvalidCapture={() => setManualOpen(true)}
        onSubmit={submit}
      >
        {showReview ? (
          <AssistantReviewCard
            id="site-dr-review"
            words={assistantCopy}
            rows={reviewRows.map((row) => ({ ...row, optional: !row.required }))}
            observations={assistantObservations ?? []}
            onEdit={editField}
          >
            {voiceNotes.length ? (
              <div className="flex flex-col gap-1.5">
                <p className="text-muted-foreground text-xs">{siteVoiceNoteCopy[locale].listTitle}</p>
                {voiceNotes.map((note, index) => (
                  // biome-ignore lint/a11y/useMediaCaption: the engineer's own spoken note, no captions exist
                  <audio
                    key={note.id}
                    controls
                    preload="metadata"
                    src={note.url}
                    aria-label={siteVoiceNoteCopy[locale].note.replace("{number}", String(index + 1))}
                    className="h-9 w-full"
                  />
                ))}
              </div>
            ) : null}
          </AssistantReviewCard>
        ) : null}
        {manualHidden ? (
          <Button type="button" variant="link" className="self-start px-0" onClick={() => setManualOpen(true)}>
            {showReview ? assistantCopy.editAll : assistantCopy.byHand}
          </Button>
        ) : null}
        {/* Spec 373: numbers by trade from the approved sheet of daily-paid workers, never a name or a wage. */}
        {locked ? null : (
          <ApprovedHeadcount
            current={{ labourCount, workers: sheet.workers }}
            locale={locale}
            projectId={projectId}
            reportDate={reportDate}
            onFill={(fill) => {
              if (fill.labourCount !== undefined) setLabourCount(fill.labourCount);
              const { workers } = fill;
              if (workers) setSheet((current) => ({ ...current, workers }));
            }}
          />
        )}
        <div hidden={manualHidden} className="flex flex-col gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Label>
              {copy.reportDate}
              <Input
                id="site-dr-date"
                type="date"
                value={reportDate}
                disabled={Boolean(history.length) || Boolean(submitCommandId)}
                onChange={(event) => setReportDate(event.target.value)}
                required
              />
            </Label>
            <Label>
              {copy.weather}
              <Input
                id="site-dr-weather"
                value={weather}
                disabled={Boolean(history.length) || Boolean(submitCommandId)}
                onChange={(event) => setWeather(event.target.value)}
              />
            </Label>
            <Label>
              {copy.labourCount}
              <Input
                id="site-dr-labour"
                type="number"
                value={labourCount}
                disabled={Boolean(history.length) || Boolean(submitCommandId)}
                onChange={(event) => setLabourCount(event.target.value)}
              />
            </Label>
            <Label>
              {copy.equipment}
              <VoiceTextarea
                id="site-dr-equipment"
                locale={locale}
                value={equipment}
                disabled={Boolean(history.length) || Boolean(submitCommandId)}
                onChange={(event) => setEquipment(event.target.value)}
              />
            </Label>
          </div>
          <Label>
            {copy.completedActivities}
            <VoiceTextarea
              id="site-dr-completed"
              locale={locale}
              value={completedActivities}
              disabled={Boolean(history.length) || Boolean(submitCommandId)}
              onChange={(event) => setCompletedActivities(event.target.value)}
            />
          </Label>
          {photoFileVersionIds.length ? (
            <ul className="flex list-none flex-wrap gap-3 p-0" aria-label={copy.draftPhotographs}>
              {photoFileVersionIds.map((fileVersionId) => {
                const photoUrl = `/api/contracts/${encodeURIComponent(contractId)}/daily-reports/${encodeURIComponent(reportId)}/photos/${encodeURIComponent(fileVersionId)}`;
                return (
                  <li key={fileVersionId}>
                    <SiteEvidencePreview
                      href={photoUrl}
                      label={copy.draftPhotographPreview}
                      previewLabel={previewCopy.previewFile}
                      closeLabel={previewCopy.closePreview}
                      downloadLabel={previewCopy.openOrDownloadFile}
                      loadingLabel={previewCopy.previewLoading}
                      unsupportedLabel={previewCopy.previewUnsupported}
                      failedLabel={previewCopy.previewFailed}
                    />
                  </li>
                );
              })}
            </ul>
          ) : null}
          <Label>
            {copy.ongoingActivities}
            <VoiceTextarea
              id="site-dr-ongoing"
              locale={locale}
              value={ongoingActivities}
              disabled={Boolean(history.length) || Boolean(submitCommandId)}
              onChange={(event) => setOngoingActivities(event.target.value)}
            />
          </Label>
          <Label>
            {copy.issues}
            <VoiceTextarea
              id="site-dr-issues"
              locale={locale}
              value={issues}
              disabled={Boolean(history.length) || Boolean(submitCommandId)}
              onChange={(event) => setIssues(event.target.value)}
            />
          </Label>
          <Label>
            {copy.delays}
            <VoiceTextarea
              id="site-dr-delays"
              locale={locale}
              value={delays}
              disabled={Boolean(history.length) || Boolean(submitCommandId)}
              onChange={(event) => setDelays(event.target.value)}
            />
          </Label>
          <div id="site-dr-sheet" tabIndex={-1}>
            <DailyReportSheetFields
              locale={locale}
              contractId={contractId}
              sheet={sheet}
              disabled={busy || Boolean(history.length) || Boolean(submitCommandId)}
              onChange={(update) => {
                setSheet(update);
                navigation.markDirty("site-daily-report-draft");
              }}
            />
          </div>
          <SiteVoiceNoteRecorder
            locale={locale}
            disabled={busy || Boolean(history.length) || Boolean(submitCommandId)}
            notes={voiceNotes}
            onChange={(notes) => {
              setVoiceNotes(notes);
              navigation.markDirty("site-daily-report-draft");
            }}
          />
          <Label>
            {copy.photograph}
            <FileDropInput
              type="file"
              accept="image/jpeg,image/png,image/webp"
              capture="environment"
              disabled={Boolean(history.length) || Boolean(submitCommandId)}
              onChange={(event) => {
                if (photoFileVersionIds.length && !window.confirm(copy.replaceDraftPhotographConfirm)) {
                  event.currentTarget.value = "";
                  return;
                }
                setPhoto(event.target.files?.[0] ?? null);
                setUploadCommandId("");
                setPhotoFileVersionIds([]);
              }}
            />
          </Label>
        </div>
        <MachineDayFields
          locale={locale}
          day={dayMachines}
          rows={dayRows}
          disabled={busy || (history.length > 0 ? Boolean(correctionCommandId) : Boolean(submitCommandId))}
          correcting={history.length > 0}
          onChange={(rows) => {
            setDayRows(rows);
            setMessage("");
            navigation.markDirty(history.length > 0 ? "site-daily-report-correction" : "site-daily-report-draft");
          }}
          onAddToReport={addMachinesToReport}
        />
        <Button type="submit" hidden={manualHidden && !showReview} disabled={busy || Boolean(history.length)}>
          {busy ? copy.issuing : copy.issue}
        </Button>
        {message ? (
          <p role="status" className="text-sm">
            {message}
          </p>
        ) : null}
      </form>
      {history.length ? (
        <div className="border-t px-6 py-4">
          <p className="font-medium">{copy.historyTitle}</p>
          {history.map((item) => (
            <p className="flex flex-wrap items-center gap-3 text-muted-foreground text-sm" key={item.reportId}>
              {interpolate(copy.historyItem, {
                reportDate: item.reportDate,
                businessVersion: new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB").format(
                  item.businessVersion,
                ),
                submittedAt: item.submittedAt,
              })}
              {UUID.test(projectId) ? (
                <Link
                  className="text-foreground underline"
                  href={`/dashboard/site/daily-reports/${encodeURIComponent(item.reportId)}/print?${new URLSearchParams({ contractId, projectId }).toString()}`}
                >
                  {sheetCopy.print}
                </Link>
              ) : null}
            </p>
          ))}
          <div
            className="mt-4 flex flex-col gap-2"
            onChange={() => navigation.markDirty("site-daily-report-correction")}
          >
            <Label>
              {copy.correctionReason}
              <VoiceTextarea
                locale={locale}
                value={correctionReason}
                disabled={busy || Boolean(correctionCommandId)}
                onChange={(event) => setCorrectionReason(event.target.value)}
              />
            </Label>
            <Label>
              {copy.correctionPhotograph}
              <FileDropInput
                key={correctionReportId || "new-correction"}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                capture="environment"
                disabled={busy || Boolean(correctionCommandId)}
                onChange={(event) => {
                  setCorrectionPhoto(event.target.files?.[0] ?? null);
                  setCorrectionUploadCommandId("");
                  setCorrectionCommandId("");
                  setCorrectionPhotoFileVersionIds([]);
                }}
              />
            </Label>
            <Button type="button" disabled={busy || !correctionReason.trim()} onClick={revise}>
              {copy.revise}
            </Button>
          </div>
        </div>
      ) : null}
    </Card>
  );
}

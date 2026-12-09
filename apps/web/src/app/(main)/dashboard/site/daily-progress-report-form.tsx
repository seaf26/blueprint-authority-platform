"use client";

import type { FormEvent } from "react";
import { useEffect, useId, useState } from "react";

import Link from "next/link";
import { useSearchParams } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { VoiceTextarea } from "@/components/voice-textarea";
import { useUnsavedDashboardNavigation } from "@/lib/hooks/use-unsaved-dashboard-navigation";
import { type DashboardLocale, dashboardMessages, interpolate } from "@/lib/i18n/dashboard-locale";
import { formatProjectDateTime, projectDateInputValue } from "@/lib/i18n/project-date";
import { phoneIsOffline, queueOutboxItem } from "@/lib/offline/client";
import { cleanSheet, type DailyReportSheet, dailyReportSheetCopy, emptySheet, isSheet, sheetHasContent } from "@/lib/site/daily-report-sheet";

import { DailyReportSheetFields } from "./daily-report-sheet-fields";

import { SiteEvidencePreview } from "./site-evidence-preview";
import { isOfflineError } from "./site-inspection-offline.mjs";
import { dailyReportOutboxItem } from "./site-offline-items.mjs";
import { siteOutboxCopy } from "./site-outbox-copy";
import { type PendingVoiceNote, SiteVoiceNoteRecorder, saveSiteVoiceNotes, siteVoiceNoteCopy } from "./site-voice-notes";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const values = (value: string) =>
  value
    .split("\n")
    .map((item) => item.trim())
    .filter(Boolean);
const isStringArray = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === "string");

type Submission = { reportId: string; reportDate: string; submittedAt: string; businessVersion: number };
type Draft = { ref: { recordId: string; businessVersion: number }; reportDate: string; projectId: string };

function formatSubmittedAt(locale: DashboardLocale, timeZone: string) {
  return formatProjectDateTime(new Date().toISOString(), locale, timeZone);
}

export function DailyProgressReportForm({ locale, timeZone, initialReportDate }: { locale: DashboardLocale; timeZone: string; initialReportDate: string }) {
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
  const csrf =
    typeof document === "undefined" ? "" : (document.cookie.match(/(?:^|; )blueprint-csrf=([^;]+)/)?.[1] ?? "");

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
      const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/daily-reports/${encodeURIComponent(forReportId)}/sheet`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
        body: JSON.stringify({ recordVersion: known, sheet: cleanSheet(sheet) }),
      });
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

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!UUID.test(contractId)) return;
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
      if (!(await saveSheet(nextReportId))) {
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
      if (!(await saveSheet(nextReportId))) {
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

  if (!UUID.test(contractId))
    return (
      <Card>
        <CardHeader>
          <CardTitle>{copy.invalidScopeTitle}</CardTitle>
          <CardDescription>{copy.invalidScopeDetail}</CardDescription>
        </CardHeader>
      </Card>
    );
  return (
    <Card>
      <CardHeader>
        <CardTitle>{copy.title}</CardTitle>
        <CardDescription>{copy.description}</CardDescription>
      </CardHeader>
      <section className="flex flex-col gap-2 px-6 pb-4" aria-labelledby={draftsHeadingId}>
        <h3 id={draftsHeadingId} className="font-medium">{copy.draftsTitle}</h3>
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
          <p role="status" className="text-sm text-muted-foreground">{copy.noDrafts}</p>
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
      <form
        className="flex flex-col gap-4 px-6 pb-6"
        onChange={() => navigation.markDirty("site-daily-report-draft")}
        onSubmit={submit}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Label>
            {copy.reportDate}
            <Input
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
              value={weather}
              disabled={Boolean(history.length) || Boolean(submitCommandId)}
              onChange={(event) => setWeather(event.target.value)}
            />
          </Label>
          <Label>
            {copy.labourCount}
            <Input
              type="number"
              value={labourCount}
              disabled={Boolean(history.length) || Boolean(submitCommandId)}
              onChange={(event) => setLabourCount(event.target.value)}
            />
          </Label>
          <Label>
            {copy.equipment}
            <VoiceTextarea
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
            locale={locale}
            value={ongoingActivities}
            disabled={Boolean(history.length) || Boolean(submitCommandId)}
            onChange={(event) => setOngoingActivities(event.target.value)}
          />
        </Label>
        <Label>
          {copy.issues}
          <VoiceTextarea
            locale={locale}
            value={issues}
            disabled={Boolean(history.length) || Boolean(submitCommandId)}
            onChange={(event) => setIssues(event.target.value)}
          />
        </Label>
        <Label>
          {copy.delays}
          <VoiceTextarea
            locale={locale}
            value={delays}
            disabled={Boolean(history.length) || Boolean(submitCommandId)}
            onChange={(event) => setDelays(event.target.value)}
          />
        </Label>
        <DailyReportSheetFields
          locale={locale}
          sheet={sheet}
          disabled={busy || Boolean(history.length) || Boolean(submitCommandId)}
          onChange={(update) => {
            setSheet(update);
            navigation.markDirty("site-daily-report-draft");
          }}
        />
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
          <Input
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
        <Button type="submit" disabled={busy || Boolean(history.length)}>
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
              <Input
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

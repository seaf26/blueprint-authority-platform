"use client";

import type { FormEvent } from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { useSearchParams } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useUnsavedDashboardNavigation } from "@/lib/hooks/use-unsaved-dashboard-navigation";
import { type DashboardLocale, dashboardMessages, interpolate } from "@/lib/i18n/dashboard-locale";
import { formatProjectDate, formatProjectDateTime } from "@/lib/i18n/project-date";

import { SiteEvidencePreview } from "./site-evidence-preview";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const list = (value: string) =>
  value
    .split("\n")
    .map((item) => item.trim())
    .filter(Boolean);
const csrf = () => document.cookie.match(/(?:^|; )blueprint-csrf=([^;]+)/)?.[1] ?? "";

type Action = {
  ref: { recordId: string; businessVersion: number };
  title: string;
  ownerAccountId: string;
  dueDate: string;
  state: "open" | "completed";
  completionEvidenceFileVersionIds: string[];
  completedAt: string | null;
};
type Minutes = {
  ref: { recordId: string; businessVersion: number };
  contractId: string;
  meetingType: string;
  meetingDate: string;
  attendeeAccountIds: string[];
  agenda: string;
  decisions: string[];
  actions: Action[];
  issuedFileVersionIds: string[];
  requiredSignatureAccountIds: string[];
  issuedByAccountId: string;
  issuedAt: string;
  supersedesMinutesRef: { recordId: string; businessVersion: number } | null;
};
type HistoryMinutes = {
  ref: { recordId: string; businessVersion: number };
  contractId: string;
  meetingType: string;
  meetingDate: string;
  issuedAt: string;
  supersedesMinutesRef: { recordId: string; businessVersion: number } | null;
};
type HistoryStatus = "loading" | "ready" | "inaccessible" | "unavailable";

function parseActions(value: string) {
  return list(value).map((line) => {
    const [title, ownerAccountId, dueDate] = line.split("|").map((item) => item.trim());
    return {
      ref: { recordType: "site-meeting-action", recordId: crypto.randomUUID(), businessVersion: 1 },
      title,
      ownerAccountId,
      dueDate,
    };
  });
}

function formatDate(value: string, locale: DashboardLocale, timeZone: string, withTime = true) {
  return withTime ? formatProjectDateTime(value, locale, timeZone) : formatProjectDate(value, locale, timeZone);
}

export function SiteMeetingMinutes({ locale, timeZone }: { locale: DashboardLocale; timeZone: string }) {
  const search = useSearchParams();
  const contractId = search.get("contractId") ?? "";
  const meetingMinutesId = search.get("meetingMinutesId") ?? "";
  const copy = dashboardMessages[locale].siteMeetingMinutes;
  const navigation = useUnsavedDashboardNavigation(copy.leaveUnsavedConfirm);
  const previewCopy = dashboardMessages[locale].siteInspection;
  const [minutes, setMinutes] = useState<Minutes | null>(null);
  const [history, setHistory] = useState<HistoryMinutes[]>([]);
  const [historyStatus, setHistoryStatus] = useState<HistoryStatus>("loading");
  const [meetingType, setMeetingType] = useState("");
  const [meetingDate, setMeetingDate] = useState("");
  const [attendees, setAttendees] = useState("");
  const [agenda, setAgenda] = useState("");
  const [decisions, setDecisions] = useState("");
  const [actions, setActions] = useState("");
  const [issuedFiles, setIssuedFiles] = useState("");
  const [requiredSignatures, setRequiredSignatures] = useState("");
  const [followUp, setFollowUp] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [issueDraftLocked, setIssueDraftLocked] = useState(false);
  const [files, setFiles] = useState<Record<string, File | null>>({});
  const [evidence, setEvidence] = useState<Record<string, string[]>>({});
  const commandIds = useRef<Record<string, string>>({});

  const recordPath = useMemo(
    () =>
      `/api/contracts/${encodeURIComponent(contractId)}/site-meeting-minutes/${encodeURIComponent(meetingMinutesId)}`,
    [contractId, meetingMinutesId],
  );
  const historyPath = useMemo(
    () => `/api/contracts/${encodeURIComponent(contractId)}/site-meeting-minutes/history`,
    [contractId],
  );

  const loadHistory = useCallback(async () => {
    if (!UUID.test(contractId)) {
      setHistory([]);
      setHistoryStatus("inaccessible");
      return;
    }
    setHistoryStatus("loading");
    try {
      const response = await fetch(historyPath, { cache: "no-store" });
      const result = await response.json().catch(() => null);
      if (response.ok && result?.status === "ready" && Array.isArray(result.items)) {
        setHistory(result.items as HistoryMinutes[]);
        setHistoryStatus("ready");
        return;
      }
      setHistory([]);
      setHistoryStatus(response.status === 401 || response.status === 403 || response.status === 404 ? "inaccessible" : "unavailable");
    } catch {
      setHistory([]);
      setHistoryStatus("unavailable");
    }
  }, [contractId, historyPath]);

  const load = useCallback(async () => {
    if (!UUID.test(contractId) || !UUID.test(meetingMinutesId)) return;
    const response = await fetch(recordPath, { cache: "no-store" });
    const result = await response.json().catch(() => null);
    if (response.ok && result?.status === "ready") {
      setMinutes(result.item as Minutes);
      setMessage("");
      return;
    }
    setMinutes(null);
    setMessage(response.status === 404 ? copy.recordUnavailable : copy.recordLoadFailed);
  }, [contractId, meetingMinutesId, recordPath, copy]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  async function issue(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!UUID.test(contractId)) return;
    const nextActions = parseActions(actions);
    if (
      !meetingType.trim() ||
      !meetingDate ||
      !agenda.trim() ||
      !list(attendees).every((id) => UUID.test(id)) ||
      !list(issuedFiles).every((id) => UUID.test(id)) ||
      !list(requiredSignatures).every((id) => UUID.test(id)) ||
      !nextActions.every(
        (action) => action.title && UUID.test(action.ownerAccountId) && /^\d{4}-\d{2}-\d{2}$/.test(action.dueDate),
      )
    ) {
      setMessage(copy.invalid);
      return;
    }
    const sourceId = followUp ? minutes?.ref.recordId : undefined;
    const issueKey = `issue:${contractId}:${sourceId ?? "new"}`;
    const recordKey = `issue-record:${contractId}:${sourceId ?? "new"}`;
    const commandId = commandIds.current[issueKey] ?? crypto.randomUUID();
    const recordId = commandIds.current[recordKey] ?? crypto.randomUUID();
    commandIds.current[issueKey] = commandId;
    commandIds.current[recordKey] = recordId;
    setBusy(true);
    setIssueDraftLocked(true);
    const endpoint = sourceId
      ? `${recordPath}/follow-ups`
      : `/api/contracts/${encodeURIComponent(contractId)}/site-meeting-minutes`;
    const body = {
      commandId,
      meetingMinutesRef: { recordType: "site-meeting-minutes", recordId, businessVersion: 1 },
      ...(sourceId
        ? {
            supersedesMinutesRef: {
              recordType: "site-meeting-minutes",
              recordId: sourceId,
              businessVersion: minutes?.ref.businessVersion ?? 1,
            },
          }
        : {}),
      meetingType: meetingType.trim(),
      meetingDate,
      attendeeAccountIds: list(attendees),
      agenda: agenda.trim(),
      decisions: list(decisions),
      actions: nextActions,
      issuedFileVersionIds: list(issuedFiles),
      requiredSignatureAccountIds: list(requiredSignatures),
    };
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf() },
        body: JSON.stringify(body),
      });
      if (response.ok) {
        delete commandIds.current[issueKey];
        delete commandIds.current[recordKey];
        navigation.clearDirty("site-meeting-minutes-draft");
        setIssueDraftLocked(false);
        setMessage(sourceId ? copy.followUpIssued : copy.issued);
        void loadHistory();
        return;
      }
      setMessage(response.status === 403 ? copy.issueForbidden : copy.issueFailed);
    } catch {
      setMessage(copy.issueInterrupted);
    } finally {
      setBusy(false);
    }
  }

  async function upload(action: Action) {
    const file = files[action.ref.recordId];
    if (!file || !minutes || !UUID.test(contractId)) return;
    const key = `upload:${action.ref.recordId}`;
    const commandId = commandIds.current[key] ?? crypto.randomUUID();
    commandIds.current[key] = commandId;
    const body = new FormData();
    body.append("file", file, file.name);
    setBusy(true);
    try {
      const response = await fetch(`${recordPath}/actions/${encodeURIComponent(action.ref.recordId)}/evidence`, {
        method: "POST",
        headers: { "X-CSRF-Token": csrf(), "Idempotency-Key": commandId },
        body,
      });
      const result = await response.json().catch(() => null);
      if (response.ok && UUID.test(result?.fileVersionId ?? "")) {
        setEvidence((current) => ({
          ...current,
          [action.ref.recordId]: [...(current[action.ref.recordId] ?? []), result.fileVersionId],
        }));
        setFiles((current) => ({ ...current, [action.ref.recordId]: null }));
        delete commandIds.current[key];
        setMessage(copy.evidenceRecorded);
        return;
      }
      setMessage(response.status === 403 || response.status === 404 ? copy.actionUnavailable : copy.evidenceFailed);
    } catch {
      setMessage(copy.evidenceFailed);
    } finally {
      setBusy(false);
    }
  }

  async function complete(action: Action) {
    if (!minutes) return;
    const completionEvidenceFileVersionIds = evidence[action.ref.recordId] ?? [];
    if (!completionEvidenceFileVersionIds.length) return;
    const key = `complete:${action.ref.recordId}`;
    const commandId = commandIds.current[key] ?? crypto.randomUUID();
    commandIds.current[key] = commandId;
    setBusy(true);
    try {
      const response = await fetch(`${recordPath}/actions/${encodeURIComponent(action.ref.recordId)}/complete`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf() },
        body: JSON.stringify({
          commandId,
          meetingMinutesBusinessVersion: minutes.ref.businessVersion,
          actionBusinessVersion: action.ref.businessVersion,
          completionEvidenceFileVersionIds,
        }),
      });
      if (response.ok) {
        delete commandIds.current[key];
        navigation.clearDirty(`site-meeting-action-${action.ref.recordId}`);
        setMessage(copy.completionRecorded);
        void load();
        return;
      }
      setMessage(response.status === 403 || response.status === 404 ? copy.ownerOnly : copy.completionFailed);
    } catch {
      setMessage(copy.completionFailed);
    } finally {
      setBusy(false);
    }
  }

  if (!UUID.test(contractId)) return null;
  let issueLabel: string = copy.issue;
  if (followUp) issueLabel = copy.issueFollowUp;
  if (busy) issueLabel = copy.saving;
  return (
    <div className="flex flex-col gap-6" dir={locale === "ar" ? "rtl" : "ltr"} lang={locale}>
      {navigation.hasUnsavedChanges ? (
        <p role="status" className="text-sm text-muted-foreground">
          {copy.unsavedChanges}
        </p>
      ) : null}
      <Card>
        <CardHeader>
          <CardTitle>{copy.title}</CardTitle>
          <CardDescription>{copy.description}</CardDescription>
        </CardHeader>
        <form
          className="flex flex-col gap-4 px-6 pb-6"
          onChange={() => navigation.markDirty("site-meeting-minutes-draft")}
          onSubmit={issue}
        >
          <Label>
            {copy.meetingType}
            <Input
              dir="auto"
              value={meetingType}
              disabled={busy || issueDraftLocked}
              onChange={(event) => setMeetingType(event.target.value)}
              required
            />
          </Label>
          <Label>
            {copy.meetingDate}
            <Input
              type="date"
              value={meetingDate}
              disabled={busy || issueDraftLocked}
              onChange={(event) => setMeetingDate(event.target.value)}
              required
            />
          </Label>
          <Label>
            {copy.attendees}
            <Textarea
              dir="ltr"
              value={attendees}
              disabled={busy || issueDraftLocked}
              onChange={(event) => setAttendees(event.target.value)}
              required
            />
          </Label>
          <Label>
            {copy.agenda}
            <Textarea
              dir="auto"
              value={agenda}
              disabled={busy || issueDraftLocked}
              onChange={(event) => setAgenda(event.target.value)}
              required
            />
          </Label>
          <details className="rounded-md border px-4 py-3">
            <summary className="focus-visible:ring-ring cursor-pointer rounded-sm text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-offset-2">
              {copy.decisionActionsSummary}
            </summary>
            <div className="grid gap-4 pt-4">
              <p className="text-muted-foreground text-sm">{copy.decisionActionsDescription}</p>
              <Label>
                {copy.decisions}
                <Textarea
                  dir="auto"
                  value={decisions}
                  disabled={busy || issueDraftLocked}
                  onChange={(event) => setDecisions(event.target.value)}
                />
              </Label>
              <Label>
                {copy.actions}
                <Textarea
                  dir="auto"
                  value={actions}
                  disabled={busy || issueDraftLocked}
                  onChange={(event) => setActions(event.target.value)}
                />
              </Label>
            </div>
          </details>
          <details className="rounded-md border px-4 py-3">
            <summary className="focus-visible:ring-ring cursor-pointer rounded-sm text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-offset-2">
              {copy.filesSignaturesSummary}
            </summary>
            <div className="grid gap-4 pt-4">
              <p className="text-muted-foreground text-sm">{copy.filesSignaturesDescription}</p>
              <Label>
                {copy.issuedFiles}
                <Textarea
                  dir="ltr"
                  value={issuedFiles}
                  disabled={busy || issueDraftLocked}
                  onChange={(event) => setIssuedFiles(event.target.value)}
                />
              </Label>
              <Label>
                {copy.requiredSignatures}
                <Textarea
                  dir="ltr"
                  value={requiredSignatures}
                  disabled={busy || issueDraftLocked}
                  onChange={(event) => setRequiredSignatures(event.target.value)}
                />
              </Label>
            </div>
          </details>
          {minutes ? (
            <Label className="flex items-center gap-2">
              <Input
                type="checkbox"
                checked={followUp}
                disabled={busy || issueDraftLocked}
                onChange={(event) => setFollowUp(event.target.checked)}
              />{" "}
              {copy.followUp}
            </Label>
          ) : null}
          <Button type="submit" disabled={busy}>
            {issueLabel}
          </Button>
        </form>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>{copy.historyTitle}</CardTitle>
          <CardDescription>{copy.historyDescription}</CardDescription>
        </CardHeader>
        <div className="flex flex-col gap-2 px-6 pb-6 text-sm">
          {historyStatus === "loading" ? (
            <p role="status" className="text-muted-foreground">{copy.historyLoading}</p>
          ) : historyStatus === "inaccessible" ? (
            <p role="status" className="text-muted-foreground">{copy.historyUnavailable}</p>
          ) : historyStatus === "unavailable" ? (
            <p role="status" className="text-muted-foreground">{copy.historyLoadFailed}</p>
          ) : history.length ? (
            history.map((item) => (
              <a
                className="text-primary underline-offset-4 hover:underline"
                href={`/dashboard/site?contractId=${encodeURIComponent(contractId)}&meetingMinutesId=${encodeURIComponent(item.ref.recordId)}`}
                key={item.ref.recordId}
              >
                <bdi dir="auto">{item.meetingType}</bdi>
                <span aria-hidden="true"> · </span>
                <bdi dir="auto">{formatDate(item.meetingDate, locale, timeZone, false)}</bdi>
                <span aria-hidden="true"> · </span>
                <span>{copy.issuedAtLabel} </span>
                <bdi dir="auto">{formatDate(item.issuedAt, locale, timeZone)}</bdi>
              </a>
            ))
          ) : (
            <p className="text-muted-foreground">{copy.historyEmpty}</p>
          )}
        </div>
      </Card>
      {minutes ? (
        <Card>
          <CardHeader>
            <CardTitle>{copy.recordTitle}</CardTitle>
            <CardDescription>
              <bdi dir="auto">{minutes.meetingType}</bdi>
              <span aria-hidden="true"> · </span>
              <bdi dir="auto">{formatDate(minutes.meetingDate, locale, timeZone, false)}</bdi>
              <span aria-hidden="true"> · </span>
              <span>{copy.issuedAtLabel} </span>
              <bdi dir="auto">{formatDate(minutes.issuedAt, locale, timeZone)}</bdi>
            </CardDescription>
          </CardHeader>
          <div className="flex flex-col gap-4 px-6 pb-6">
            <p><bdi dir="auto">{minutes.agenda}</bdi></p>
            <div>
              <p className="font-medium">{copy.recordDecisions}</p>
              {minutes.decisions.map((decision) => (
                <p className="text-muted-foreground text-sm" key={decision}>
                  <bdi dir="auto">{decision}</bdi>
                </p>
              ))}
            </div>
            <div>
              <p className="font-medium">{copy.actionStatus}</p>
              {minutes.actions.map((action) => (
                <div
                  className="mt-3 rounded-md border p-3"
                  key={action.ref.recordId}
                  id={`site-meeting-action-${action.ref.recordId}`}
                >
                  <p className="font-medium"><bdi dir="auto">{action.title}</bdi></p>
                  <p className="text-muted-foreground text-sm">
                    <span>{copy.actionOwnerLabel} </span>
                    <bdi dir="ltr">{action.ownerAccountId}</bdi>
                    <span> · {copy.actionDueLabel} </span>
                    <bdi dir="auto">{formatDate(action.dueDate, locale, timeZone, false)}</bdi>
                    <span> · {copy[action.state]}</span>
                  </p>
                  {action.state === "completed" ? (
                    <div className="flex flex-col gap-1 text-sm">
                      <p className="text-muted-foreground">
                        <span>{copy.completionDateLabel} </span>
                        <bdi dir="auto">{action.completedAt ? formatDate(action.completedAt, locale, timeZone) : "—"}</bdi>
                        <span> · </span>
                        <bdi dir="auto">
                          {interpolate(copy.completionEvidenceCount, {
                            count: new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB").format(
                              action.completionEvidenceFileVersionIds.length,
                            ),
                          })}
                        </bdi>
                      </p>
                      {action.completionEvidenceFileVersionIds.map((fileVersionId, index) => (
                        <SiteEvidencePreview
                          closeLabel={previewCopy.closePreview}
                          downloadLabel={previewCopy.openOrDownloadFile}
                          failedLabel={previewCopy.previewFailed}
                          href={`/api/contracts/${encodeURIComponent(minutes.contractId)}/site-meeting-minutes/${encodeURIComponent(minutes.ref.recordId)}/actions/${encodeURIComponent(action.ref.recordId)}/evidence/${encodeURIComponent(fileVersionId)}`}
                          key={fileVersionId}
                          label={previewCopy.evidenceFor.replace("{number}", new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB").format(index + 1))}
                          loadingLabel={previewCopy.previewLoading}
                          previewLabel={previewCopy.previewFile}
                          unsupportedLabel={previewCopy.previewUnsupported}
                        />
                      ))}
                    </div>
                  ) : (
                    <div className="mt-3 flex flex-col gap-2">
                      <Input
                        key={`${action.ref.recordId}:${evidence[action.ref.recordId]?.length ?? 0}`}
                        type="file"
                        disabled={busy}
                        onChange={(event) =>
                          {
                            navigation.markDirty(`site-meeting-action-${action.ref.recordId}`);
                            setFiles((current) => ({
                              ...current,
                              [action.ref.recordId]: event.target.files?.[0] ?? null,
                            }));
                          }
                        }
                      />
                      <Button
                        type="button"
                        disabled={busy || !files[action.ref.recordId]}
                        onClick={() => void upload(action)}
                      >
                        {copy.uploadEvidence}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        disabled={busy || !evidence[action.ref.recordId]?.length}
                        onClick={() => void complete(action)}
                      >
                        {copy.recordCompletion}
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </Card>
      ) : null}
      {message ? (
        <p role="status" aria-live="polite" className="text-sm">
          {message}
        </p>
      ) : null}
    </div>
  );
}

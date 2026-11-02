"use client";

import type { FormEvent } from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { useSearchParams } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { type DashboardLocale, dashboardMessages, interpolate } from "@/lib/i18n/dashboard-locale";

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

function formatDate(value: string, locale: DashboardLocale, withTime = true) {
  const options = withTime
    ? ({ dateStyle: "medium", timeStyle: "short" } as const)
    : ({ dateStyle: "medium" } as const);
  return new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", options).format(new Date(value));
}

export function SiteMeetingMinutes({ locale }: { locale: DashboardLocale }) {
  const search = useSearchParams();
  const contractId = search.get("contractId") ?? "";
  const meetingMinutesId = search.get("meetingMinutesId") ?? "";
  const copy = dashboardMessages[locale].siteMeetingMinutes;
  const previewCopy = dashboardMessages[locale].siteInspection;
  const [minutes, setMinutes] = useState<Minutes | null>(null);
  const [history, setHistory] = useState<HistoryMinutes[]>([]);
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
    if (!UUID.test(contractId)) return;
    const response = await fetch(historyPath, { cache: "no-store" });
    const result = await response.json().catch(() => null);
    if (response.ok && result?.status === "ready" && Array.isArray(result.items)) {
      setHistory(result.items as HistoryMinutes[]);
      return;
    }
    setHistory([]);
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
    setBusy(true);
    const commandId = crypto.randomUUID();
    const sourceId = followUp ? minutes?.ref.recordId : undefined;
    const endpoint = sourceId
      ? `${recordPath}/follow-ups`
      : `/api/contracts/${encodeURIComponent(contractId)}/site-meeting-minutes`;
    const body = {
      commandId,
      meetingMinutesRef: { recordType: "site-meeting-minutes", recordId: crypto.randomUUID(), businessVersion: 1 },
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
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf() },
      body: JSON.stringify(body),
    });
    setBusy(false);
    if (response.ok) {
      setMessage(sourceId ? copy.followUpIssued : copy.issued);
      void loadHistory();
      return;
    }
    setMessage(response.status === 403 ? copy.issueForbidden : copy.issueFailed);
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
    const response = await fetch(`${recordPath}/actions/${encodeURIComponent(action.ref.recordId)}/evidence`, {
      method: "POST",
      headers: { "X-CSRF-Token": csrf(), "Idempotency-Key": commandId },
      body,
    });
    const result = await response.json().catch(() => null);
    setBusy(false);
    if (response.ok && UUID.test(result?.fileVersionId ?? "")) {
      setEvidence((current) => ({
        ...current,
        [action.ref.recordId]: [...(current[action.ref.recordId] ?? []), result.fileVersionId],
      }));
      setMessage(copy.evidenceRecorded);
      return;
    }
    setMessage(response.status === 403 || response.status === 404 ? copy.actionUnavailable : copy.evidenceFailed);
  }

  async function complete(action: Action) {
    if (!minutes) return;
    const completionEvidenceFileVersionIds = evidence[action.ref.recordId] ?? [];
    if (!completionEvidenceFileVersionIds.length) return;
    const key = `complete:${action.ref.recordId}`;
    const commandId = commandIds.current[key] ?? crypto.randomUUID();
    commandIds.current[key] = commandId;
    setBusy(true);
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
    setBusy(false);
    if (response.ok) {
      setMessage(copy.completionRecorded);
      void load();
      return;
    }
    setMessage(response.status === 403 || response.status === 404 ? copy.ownerOnly : copy.completionFailed);
  }

  if (!UUID.test(contractId)) return null;
  let issueLabel: string = copy.issue;
  if (followUp) issueLabel = copy.issueFollowUp;
  if (busy) issueLabel = copy.saving;
  return (
    <div className="flex flex-col gap-6" dir={locale === "ar" ? "rtl" : "ltr"} lang={locale}>
      <Card>
        <CardHeader>
          <CardTitle>{copy.title}</CardTitle>
          <CardDescription>{copy.description}</CardDescription>
        </CardHeader>
        <form className="flex flex-col gap-4 px-6 pb-6" onSubmit={issue}>
          <Label>
            {copy.meetingType}
            <Input value={meetingType} onChange={(event) => setMeetingType(event.target.value)} required />
          </Label>
          <Label>
            {copy.meetingDate}
            <Input type="date" value={meetingDate} onChange={(event) => setMeetingDate(event.target.value)} required />
          </Label>
          <Label>
            {copy.attendees}
            <Textarea value={attendees} onChange={(event) => setAttendees(event.target.value)} required />
          </Label>
          <Label>
            {copy.agenda}
            <Textarea value={agenda} onChange={(event) => setAgenda(event.target.value)} required />
          </Label>
          <Label>
            {copy.decisions}
            <Textarea value={decisions} onChange={(event) => setDecisions(event.target.value)} />
          </Label>
          <Label>
            {copy.actions}
            <Textarea value={actions} onChange={(event) => setActions(event.target.value)} />
          </Label>
          <Label>
            {copy.issuedFiles}
            <Textarea value={issuedFiles} onChange={(event) => setIssuedFiles(event.target.value)} />
          </Label>
          <Label>
            {copy.requiredSignatures}
            <Textarea value={requiredSignatures} onChange={(event) => setRequiredSignatures(event.target.value)} />
          </Label>
          {minutes ? (
            <Label className="flex items-center gap-2">
              <Input type="checkbox" checked={followUp} onChange={(event) => setFollowUp(event.target.checked)} />{" "}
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
          {history.length ? (
            history.map((item) => (
              <a
                className="text-primary underline-offset-4 hover:underline"
                href={`/dashboard/site?contractId=${encodeURIComponent(contractId)}&meetingMinutesId=${encodeURIComponent(item.ref.recordId)}`}
                key={item.ref.recordId}
              >
                {interpolate(copy.historyItem, {
                  meetingType: item.meetingType,
                  meetingDate: formatDate(item.meetingDate, locale, false),
                  issuedAt: formatDate(item.issuedAt, locale),
                })}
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
              {interpolate(copy.recordItem, {
                meetingType: minutes.meetingType,
                meetingDate: formatDate(minutes.meetingDate, locale, false),
                issuedAt: formatDate(minutes.issuedAt, locale),
              })}
            </CardDescription>
          </CardHeader>
          <div className="flex flex-col gap-4 px-6 pb-6">
            <p>{minutes.agenda}</p>
            <div>
              <p className="font-medium">{copy.recordDecisions}</p>
              {minutes.decisions.map((decision) => (
                <p className="text-muted-foreground text-sm" key={decision}>
                  {decision}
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
                  <p className="font-medium">{action.title}</p>
                  <p className="text-muted-foreground text-sm">
                    {interpolate(copy.actionDetails, {
                      ownerAccountId: action.ownerAccountId,
                      dueDate: formatDate(action.dueDate, locale, false),
                      state: copy[action.state],
                    })}
                  </p>
                  {action.state === "completed" ? (
                    <div className="flex flex-col gap-1 text-sm">
                      <p className="text-muted-foreground">
                        {interpolate(copy.completionDetails, {
                          completedAt: action.completedAt ? formatDate(action.completedAt, locale) : "—",
                          count: action.completionEvidenceFileVersionIds.length,
                        })}
                      </p>
                      {action.completionEvidenceFileVersionIds.map((fileVersionId, index) => (
                        <SiteEvidencePreview
                          closeLabel={previewCopy.closePreview}
                          downloadLabel={previewCopy.openOrDownloadFile}
                          failedLabel={previewCopy.previewFailed}
                          href={`/api/contracts/${encodeURIComponent(minutes.contractId)}/site-meeting-minutes/${encodeURIComponent(minutes.ref.recordId)}/actions/${encodeURIComponent(action.ref.recordId)}/evidence/${encodeURIComponent(fileVersionId)}`}
                          key={fileVersionId}
                          label={previewCopy.evidenceFor.replace("{number}", String(index + 1))}
                          loadingLabel={previewCopy.previewLoading}
                          previewLabel={previewCopy.previewFile}
                          unsupportedLabel={previewCopy.previewUnsupported}
                        />
                      ))}
                    </div>
                  ) : (
                    <div className="mt-3 flex flex-col gap-2">
                      <Input
                        type="file"
                        onChange={(event) =>
                          setFiles((current) => ({
                            ...current,
                            [action.ref.recordId]: event.target.files?.[0] ?? null,
                          }))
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

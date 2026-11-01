"use client";

import type { FormEvent } from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { useSearchParams } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { type DashboardLocale, dashboardMessages } from "@/lib/i18n/dashboard-locale";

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

export function SiteMeetingMinutes({ locale }: { locale: DashboardLocale }) {
  const search = useSearchParams();
  const contractId = search.get("contractId") ?? "";
  const meetingMinutesId = search.get("meetingMinutesId") ?? "";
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
    setMessage(
      response.status === 404
        ? "This meeting record is unavailable in the current Contract scope."
        : "The meeting record could not be loaded.",
    );
  }, [contractId, meetingMinutesId, recordPath]);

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
      setMessage("Enter complete exact IDs and action lines in the documented format.");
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
      setMessage(sourceId ? "Linked immutable follow-up issued." : "Meeting minutes issued as an immutable record.");
      void loadHistory();
      return;
    }
    setMessage(
      response.status === 403
        ? "The current account cannot issue this record."
        : "The minutes were not confirmed. Retry only after reviewing the current Contract scope.",
    );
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
      setMessage("Exact evidence was recorded. Complete the action when all required evidence is attached.");
      return;
    }
    setMessage(
      response.status === 403 || response.status === 404
        ? "This action is unavailable to the current account."
        : "Evidence was not confirmed. Keep the same file and retry.",
    );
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
      setMessage("Action completion recorded with its exact evidence.");
      void load();
      return;
    }
    setMessage(
      response.status === 403 || response.status === 404
        ? "Only the assigned current owner can complete this action."
        : "Action completion was not confirmed. Review the record and retry.",
    );
  }

  if (!UUID.test(contractId)) return null;
  let issueLabel = "Issue meeting minutes";
  if (followUp) issueLabel = "Issue follow-up";
  if (busy) issueLabel = "Saving…";
  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader>
          <CardTitle>Site meeting minutes</CardTitle>
          <CardDescription>
            Use exact Contract, account, and FileVersion IDs when issuing. Saved history returns only scoped meeting
            summaries and exact meeting references.
          </CardDescription>
        </CardHeader>
        <form className="flex flex-col gap-4 px-6 pb-6" onSubmit={issue}>
          <Label>
            Meeting type
            <Input value={meetingType} onChange={(event) => setMeetingType(event.target.value)} required />
          </Label>
          <Label>
            Meeting date
            <Input type="date" value={meetingDate} onChange={(event) => setMeetingDate(event.target.value)} required />
          </Label>
          <Label>
            Attendee account IDs (one per line)
            <Textarea value={attendees} onChange={(event) => setAttendees(event.target.value)} required />
          </Label>
          <Label>
            Agenda
            <Textarea value={agenda} onChange={(event) => setAgenda(event.target.value)} required />
          </Label>
          <Label>
            Decisions (one per line)
            <Textarea value={decisions} onChange={(event) => setDecisions(event.target.value)} />
          </Label>
          <Label>
            Actions — title | owner account UUID | due date (one per line)
            <Textarea value={actions} onChange={(event) => setActions(event.target.value)} />
          </Label>
          <Label>
            Issued FileVersion IDs (one per line)
            <Textarea value={issuedFiles} onChange={(event) => setIssuedFiles(event.target.value)} />
          </Label>
          <Label>
            Required signature account IDs (opaque references; no legal validity is asserted)
            <Textarea value={requiredSignatures} onChange={(event) => setRequiredSignatures(event.target.value)} />
          </Label>
          {minutes ? (
            <Label className="flex items-center gap-2">
              <Input type="checkbox" checked={followUp} onChange={(event) => setFollowUp(event.target.checked)} /> Issue
              linked immutable follow-up to this loaded record
            </Label>
          ) : null}
          <Button type="submit" disabled={busy}>
            {issueLabel}
          </Button>
        </form>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Saved meeting history</CardTitle>
          <CardDescription>Only meeting summaries visible in the current Contract scope are listed.</CardDescription>
        </CardHeader>
        <div className="flex flex-col gap-2 px-6 pb-6 text-sm">
          {history.length ? (
            history.map((item) => (
              <a
                className="text-primary underline-offset-4 hover:underline"
                href={`/dashboard/site?contractId=${encodeURIComponent(contractId)}&meetingMinutesId=${encodeURIComponent(item.ref.recordId)}`}
                key={item.ref.recordId}
              >
                {item.meetingType} · {item.meetingDate} · issued {item.issuedAt}
              </a>
            ))
          ) : (
            <p className="text-muted-foreground">
              No saved meeting minutes are available in the current Contract scope.
            </p>
          )}
        </div>
      </Card>
      {minutes ? (
        <Card>
          <CardHeader>
            <CardTitle>Issued meeting minutes</CardTitle>
            <CardDescription>
              {minutes.meetingType} · {minutes.meetingDate} · issued {minutes.issuedAt}
            </CardDescription>
          </CardHeader>
          <div className="flex flex-col gap-4 px-6 pb-6">
            <p>{minutes.agenda}</p>
            <div>
              <p className="font-medium">Decisions</p>
              {minutes.decisions.map((decision) => (
                <p className="text-muted-foreground text-sm" key={decision}>
                  {decision}
                </p>
              ))}
            </div>
            <div>
              <p className="font-medium">Action status</p>
              {minutes.actions.map((action) => (
                <div
                  className="mt-3 rounded-md border p-3"
                  key={action.ref.recordId}
                  id={`site-meeting-action-${action.ref.recordId}`}
                >
                  <p className="font-medium">{action.title}</p>
                  <p className="text-muted-foreground text-sm">
                    Owner {action.ownerAccountId} · due {action.dueDate} · {action.state}
                  </p>
                  {action.state === "completed" ? (
                    <div className="flex flex-col gap-1 text-sm">
                      <p className="text-muted-foreground">
                        Completed {action.completedAt} with {action.completionEvidenceFileVersionIds.length} evidence
                        version(s).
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
                        Upload exact evidence
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        disabled={busy || !evidence[action.ref.recordId]?.length}
                        onClick={() => void complete(action)}
                      >
                        Record completion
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

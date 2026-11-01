"use client";

import type { FormEvent } from "react";
import { useCallback, useEffect, useState } from "react";

import { useSearchParams } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { type DashboardLocale, dashboardMessages } from "@/lib/i18n/dashboard-locale";

import { SiteEvidencePreview } from "./site-evidence-preview";

type Ncr = {
  ref: { recordId: string; businessVersion: number };
  contractId: string;
  discipline: string;
  location: string;
  description: string;
  correctiveAction: string;
  severity: string;
  state: "open" | "closed";
  origin: "manual";
  responsibleCompanyId: string;
  issuedByAccountId: string;
  issuedAt: string;
  ageHours: number;
  deadlineAt: string;
  evidenceCount: number;
  evidence: Array<{ kind: "ncr" | "response" | "decision"; fileVersionId: string }>;
  latestResponseRef: { recordId: string; businessVersion: number } | null;
};
type ListResult = { status: string; items?: Ncr[] };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const disciplines = ["Architectural", "Structural", "Mechanical", "Electrical", "Plumbing"];
const csrf = () =>
  typeof document === "undefined" ? "" : (document.cookie.match(/(?:^|; )blueprint-csrf=([^;]+)/)?.[1] ?? "");
const isoOffset = (value: string) => new Date(value).toISOString().replace(/\.000Z$/, "+00:00");
const failureMessage = (status: number, forbidden: string, conflict: string, fallback: string) => {
  if (status === 403) return forbidden;
  if (status === 409) return conflict;
  return fallback;
};
async function upload(
  contractId: string,
  ncrId: string,
  kind: "ncr" | "response" | "decision",
  recordId: string,
  file: File,
  commandId: string,
  discipline?: string,
) {
  const form = new FormData();
  form.append("commandId", commandId);
  form.append("discipline", discipline ?? "");
  form.append("file", file, file.name);
  form.append("kind", kind);
  form.append("ncrId", ncrId);
  form.append("recordId", recordId);
  const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/site-ncrs/evidence`, {
    method: "POST",
    headers: { "X-CSRF-Token": csrf() },
    body: form,
  });
  const body = (await response.json().catch(() => null)) as { fileVersionId?: string } | null;
  return response.ok && UUID.test(body?.fileVersionId ?? "") ? (body?.fileVersionId ?? null) : null;
}

export function SiteNcrWorkflow({ locale }: { locale: DashboardLocale }) {
  const previewCopy = dashboardMessages[locale].siteInspection;
  const search = useSearchParams();
  const contractId = search.get("contractId") ?? "";
  const [state, setState] = useState<"loading" | "ready" | "hidden" | "unavailable">("loading");
  const [items, setItems] = useState<Ncr[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [ncrId, setNcrId] = useState("");
  const [raiseCommandId, setRaiseCommandId] = useState("");
  const [raiseUploadCommandId, setRaiseUploadCommandId] = useState("");
  const [raiseFileVersionId, setRaiseFileVersionId] = useState("");
  const [discipline, setDiscipline] = useState("Structural");
  const [location, setLocation] = useState("");
  const [description, setDescription] = useState("");
  const [severity, setSeverity] = useState("");
  const [correctiveAction, setCorrectiveAction] = useState("");
  const [deadline, setDeadline] = useState("");
  const [observationFile, setObservationFile] = useState<File | null>(null);

  const refresh = useCallback(
    async (alive?: () => boolean) => {
      if (!UUID.test(contractId)) return setState("hidden");
      try {
        const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/site-ncrs`, {
          cache: "no-store",
        });
        const body = (await response.json().catch(() => null)) as ListResult | null;
        if (alive && !alive()) return;
        if (response.status === 401 || response.status === 403 || response.status === 404) return setState("hidden");
        if (!response.ok || !Array.isArray(body?.items)) return setState("unavailable");
        setItems(body.items);
        setState("ready");
      } catch {
        if (!alive || alive()) setState("unavailable");
      }
    },
    [contractId],
  );

  useEffect(() => {
    let alive = true;
    void refresh(() => alive);
    return () => {
      alive = false;
    };
  }, [refresh]);

  async function raise(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!observationFile || !deadline || busy) return;
    setBusy(true);
    setMessage("");
    const id = ncrId || crypto.randomUUID();
    const uploadKey = raiseUploadCommandId || crypto.randomUUID();
    const commandKey = raiseCommandId || crypto.randomUUID();
    setNcrId(id);
    setRaiseUploadCommandId(uploadKey);
    setRaiseCommandId(commandKey);
    try {
      let fileVersionId = raiseFileVersionId;
      if (!fileVersionId) {
        fileVersionId = (await upload(contractId, id, "ncr", id, observationFile, uploadKey, discipline)) ?? "";
        if (!fileVersionId) {
          setMessage("The observation evidence was not confirmed. Keep this draft open and retry with the same file.");
          return;
        }
        setRaiseFileVersionId(fileVersionId);
      }
      const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/site-ncrs/raise`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf() },
        body: JSON.stringify({
          ncrId: id,
          commandId: commandKey,
          discipline,
          location,
          description,
          severity,
          correctiveAction,
          deadlineAt: isoOffset(deadline),
          evidenceFileVersionIds: [fileVersionId],
        }),
      });
      if (!response.ok) {
        setMessage(
          failureMessage(
            response.status,
            "Your current role cannot raise an NCR on this Contract.",
            "The NCR or evidence version changed. Keep the draft open and review before retrying.",
            "The NCR was not confirmed. Keep this draft unchanged and retry.",
          ),
        );
        return;
      }
      setMessage("NCR issued and saved. It is now visible to authorised Contract participants.");
      setNcrId("");
      setRaiseCommandId("");
      setRaiseUploadCommandId("");
      setRaiseFileVersionId("");
      setObservationFile(null);
      setLocation("");
      setDescription("");
      setSeverity("");
      setCorrectiveAction("");
      setDeadline("");
      await refresh();
    } catch {
      setMessage("The connection was interrupted. Keep this draft open and retry with the same details.");
    } finally {
      setBusy(false);
    }
  }

  async function respond(ncr: Ncr, event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const actionTaken = String(form.get("actionTaken") ?? "").trim();
    const file = form.get("evidence") as File | null;
    if (!actionTaken || !file || busy) return;
    setBusy(true);
    setMessage("");
    const responseId = crypto.randomUUID();
    const commandId = crypto.randomUUID();
    const uploadId = crypto.randomUUID();
    try {
      const fileVersionId = await upload(contractId, ncr.ref.recordId, "response", responseId, file, uploadId);
      if (!fileVersionId) {
        setMessage("Response evidence could not be uploaded. Check your Contractor Site Manager access and retry.");
        return;
      }
      const response = await fetch(
        `/api/contracts/${encodeURIComponent(contractId)}/site-ncrs/${encodeURIComponent(ncr.ref.recordId)}/respond`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf() },
          body: JSON.stringify({
            businessVersion: ncr.ref.businessVersion,
            commandId,
            responseId,
            responseBusinessVersion: (ncr.latestResponseRef?.businessVersion ?? 0) + 1,
            actionTaken,
            completedAt: isoOffset(new Date().toISOString()),
            evidenceFileVersionIds: [fileVersionId],
          }),
        },
      );
      if (!response.ok) {
        setMessage(
          failureMessage(
            response.status,
            "Your current role cannot submit this NCR response.",
            "The NCR changed. Refresh the list before responding.",
            "The response was not confirmed. Refresh and retry.",
          ),
        );
        return;
      }
      setMessage("Response submitted. The NCR remains open until the Consultant records a decision.");
      await refresh();
    } catch {
      setMessage("The connection was interrupted. Check the NCR before retrying.");
    } finally {
      setBusy(false);
    }
  }

  async function review(ncr: Ncr, event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ncr.latestResponseRef || busy) return;
    const form = new FormData(event.currentTarget);
    const decision = String(form.get("decision") ?? "further-instructions") as "closed" | "further-instructions";
    const reason = String(form.get("reason") ?? "").trim();
    const furtherInstructions = String(form.get("furtherInstructions") ?? "").trim();
    const file = form.get("evidence") as File | null;
    if (!reason) {
      setMessage("Add a reason before recording the Consultant decision.");
      return;
    }
    if (decision === "closed" && !file) {
      setMessage("Closure requires supporting evidence.");
      return;
    }
    if (decision === "further-instructions" && !furtherInstructions) {
      setMessage("Add the follow-up instructions before leaving this NCR open.");
      return;
    }
    setBusy(true);
    setMessage("");
    const decisionId = crypto.randomUUID();
    const commandId = crypto.randomUUID();
    try {
      let evidenceFileVersionIds: string[] = [];
      if (file) {
        const fileVersionId = await upload(
          contractId,
          ncr.ref.recordId,
          "decision",
          decisionId,
          file,
          crypto.randomUUID(),
        );
        if (!fileVersionId) {
          setMessage("Decision evidence could not be uploaded. Keep this review open and retry.");
          return;
        }
        evidenceFileVersionIds = [fileVersionId];
      }
      const response = await fetch(
        `/api/contracts/${encodeURIComponent(contractId)}/site-ncrs/${encodeURIComponent(ncr.ref.recordId)}/review`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf() },
          body: JSON.stringify({
            businessVersion: ncr.ref.businessVersion,
            commandId,
            decisionId,
            responseId: ncr.latestResponseRef.recordId,
            responseBusinessVersion: ncr.latestResponseRef.businessVersion,
            decision,
            reason,
            furtherInstructions: decision === "further-instructions" ? furtherInstructions : null,
            evidenceFileVersionIds,
          }),
        },
      );
      if (!response.ok) {
        setMessage(
          failureMessage(
            response.status,
            "Your current role cannot review this NCR.",
            "The response or NCR version changed. Refresh before deciding.",
            "The decision was not confirmed. Refresh and retry.",
          ),
        );
        return;
      }
      setMessage(
        decision === "closed"
          ? "NCR closed with a reason and evidence. This does not approve a payable quantity."
          : "Further instructions recorded. The NCR remains open.",
      );
      await refresh();
    } catch {
      setMessage("The connection was interrupted. Check the current NCR status before retrying.");
    } finally {
      setBusy(false);
    }
  }

  if (state === "hidden") return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Non-conformance reports</CardTitle>
        <CardDescription>
          Track Site issues against this Contract. A Contractor response does not close the issue; only a separate
          Consultant decision can close a manual NCR.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        {state === "loading" ? <p role="status">Loading authorised NCR summaries…</p> : null}
        {state === "unavailable" ? (
          <p role="status">NCR summaries are temporarily unavailable. Refresh to try again.</p>
        ) : null}
        {state === "ready" && items.length === 0 ? (
          <p role="status">No NCRs are available for this Contract under your current access.</p>
        ) : null}
        {items.map((item) => (
          <details
            key={item.ref.recordId}
            id={`site-ncr-${item.ref.recordId}`}
            className="rounded-md border p-4"
            open={item.state === "open"}
          >
            <summary className="cursor-pointer font-medium">
              {item.severity} · {item.state === "open" ? "Open" : "Closed"} · {item.location}
            </summary>
            <div className="mt-3 flex flex-col gap-2 text-sm">
              <p>{item.description}</p>
              <p>Required action: {item.correctiveAction ?? "See the original NCR"}</p>
              <p className="text-muted-foreground">
                {item.discipline} · issued {new Date(item.issuedAt).toLocaleString()} · {item.ageHours} hours old · due{" "}
                {new Date(item.deadlineAt).toLocaleString()}
              </p>
              <div>
                <p className="text-muted-foreground">
                  {item.evidenceCount} exact-version evidence file(s) · Contract {item.contractId}
                </p>
                {item.evidence.length > 0 ? (
                  <ul className="mt-1 list-inside list-disc">
                    {item.evidence.map((entry, index) => (
                      <li key={`${contractId}:${item.ref.recordId}:${entry.kind}:${entry.fileVersionId}`}>
                        <SiteEvidencePreview
                          closeLabel={previewCopy.closePreview}
                          downloadLabel={previewCopy.openOrDownloadFile}
                          failedLabel={previewCopy.previewFailed}
                          href={`/api/contracts/${encodeURIComponent(contractId)}/site-ncrs/${encodeURIComponent(item.ref.recordId)}/evidence/${entry.kind}/${encodeURIComponent(entry.fileVersionId)}`}
                          label={previewCopy.evidenceFor.replace("{number}", String(index + 1))}
                          loadingLabel={previewCopy.previewLoading}
                          previewLabel={previewCopy.previewFile}
                          unsupportedLabel={previewCopy.previewUnsupported}
                        />
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
              {item.state === "open" ? (
                <div className="grid gap-4 border-t pt-4 md:grid-cols-2">
                  <form className="flex flex-col gap-3" onSubmit={(event) => void respond(item, event)}>
                    <h3 className="font-medium">Contractor response</h3>
                    <Label>
                      Action taken
                      <Textarea name="actionTaken" required maxLength={10000} />
                    </Label>
                    <Label>
                      Completion evidence
                      <Input name="evidence" type="file" required />
                    </Label>
                    <Button type="submit" disabled={busy}>
                      Submit response
                    </Button>
                  </form>
                  {item.latestResponseRef ? (
                    <form className="flex flex-col gap-3" onSubmit={(event) => void review(item, event)}>
                      <h3 className="font-medium">Consultant review</h3>
                      <Label>
                        Decision
                        <NativeSelect name="decision" defaultValue="further-instructions">
                          <option value="further-instructions">Give further instructions</option>
                          <option value="closed">Close NCR</option>
                        </NativeSelect>
                      </Label>
                      <Label>
                        Reason
                        <Textarea name="reason" required maxLength={10000} />
                      </Label>
                      <Label>
                        Further instructions
                        <Textarea name="furtherInstructions" maxLength={10000} />
                      </Label>
                      <Label>
                        Closure evidence (required to close)
                        <Input name="evidence" type="file" />
                      </Label>
                      <Button type="submit" disabled={busy}>
                        Record Consultant decision
                      </Button>
                    </form>
                  ) : null}
                </div>
              ) : null}
            </div>
          </details>
        ))}
        <form className="flex flex-col gap-3 border-t pt-5" onSubmit={(event) => void raise(event)}>
          <h3 className="font-medium">Raise a manual NCR</h3>
          <p className="text-muted-foreground text-sm">
            For an observed problem that does not come from a Grade D inspection.
          </p>
          <div className="grid gap-3 md:grid-cols-2">
            <Label>
              Discipline
              <NativeSelect value={discipline} onChange={(event) => setDiscipline(event.target.value)}>
                {disciplines.map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </NativeSelect>
            </Label>
            <Label>
              Severity
              <Input value={severity} onChange={(event) => setSeverity(event.target.value)} maxLength={32} required />
            </Label>
            <Label>
              Location
              <Input value={location} onChange={(event) => setLocation(event.target.value)} maxLength={255} required />
            </Label>
            <Label>
              Corrective action deadline
              <Input
                type="datetime-local"
                value={deadline}
                onChange={(event) => setDeadline(event.target.value)}
                required
              />
            </Label>
          </div>
          <Label>
            Description
            <Textarea
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              maxLength={10000}
              required
            />
          </Label>
          <Label>
            Required corrective action
            <Textarea
              value={correctiveAction}
              onChange={(event) => setCorrectiveAction(event.target.value)}
              maxLength={10000}
              required
            />
          </Label>
          <Label>
            Observation evidence
            <Input type="file" required onChange={(event) => setObservationFile(event.target.files?.[0] ?? null)} />
          </Label>
          <Button type="submit" disabled={busy || state !== "ready"}>
            {busy ? "Saving…" : "Raise NCR"}
          </Button>
        </form>
        <div className="flex items-center gap-3">
          <Button type="button" variant="outline" disabled={busy} onClick={() => void refresh()}>
            Refresh NCRs
          </Button>
          {message ? (
            <p role="status" aria-live="polite" className="text-sm">
              {message}
            </p>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}

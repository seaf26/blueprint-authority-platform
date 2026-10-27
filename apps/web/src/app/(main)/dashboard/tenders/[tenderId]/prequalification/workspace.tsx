"use client";

import { useMemo, useRef, useState, useTransition } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { TenderPrequalificationWorkspace as Workspace } from "@/server/auth/dashboard-data.mjs";

type Props = { workspace: Workspace };
type EvidenceVersion = Workspace["evidenceVersions"][number];

function csrfToken(): string | null {
  if (typeof document === "undefined") return null;
  const cookie = document.cookie.split(";").map((part) => part.trim()).find((part) => part.startsWith("blueprint-csrf="));
  if (!cookie) return null;
  try { return decodeURIComponent(cookie.slice("blueprint-csrf=".length)); } catch { return null; }
}

function notExpired(expiresAt: string | null): boolean {
  return expiresAt === null || expiresAt >= new Date().toISOString().slice(0, 10);
}

export function TenderPrequalificationWorkspace({ workspace: initialWorkspace }: Props) {
  const [workspace, setWorkspace] = useState(initialWorkspace);
  const [selected, setSelected] = useState<Record<string, string>>(() => {
    const values: Record<string, string> = {};
    for (const requirement of initialWorkspace.requiredEvidence) {
      const version = [...initialWorkspace.evidenceVersions].reverse().find((item) => item.evidenceKind === requirement.evidenceKind && notExpired(item.expiresAt));
      if (version) values[requirement.evidenceKind] = version.fileVersionId;
    }
    return values;
  });
  const [message, setMessage] = useState("");
  const [isPending, startTransition] = useTransition();
  const [uploadKind, setUploadKind] = useState(initialWorkspace.requiredEvidence[0]?.evidenceKind ?? "");
  const pendingUpload = useRef<{ fingerprint: string; commandId: string } | null>(null);
  const pendingSubmissionCommand = useRef<string | null>(null);
  const selectedCount = useMemo(() => workspace.requiredEvidence.filter((item) => selected[item.evidenceKind]).length, [workspace.requiredEvidence, selected]);
  const requiredCount = workspace.requiredEvidence.length;
  const canMakeAttempt = workspace.attempts.length === 0 || (workspace.attempts.length === 1 && workspace.attempts[0].decision === "Fail");

  function upload(file: File, expiresAt: string) {
    const csrf = csrfToken();
    if (!csrf) { setMessage("Refresh the page to restore your secure session."); return; }
    const body = new FormData();
    body.set("registration_id", workspace.registrationId);
    body.set("evidence_kind", uploadKind);
    if (expiresAt) body.set("expires_at", expiresAt);
    body.set("file", file);
    const fingerprint = `${uploadKind}\u0000${expiresAt}\u0000${file.name}\u0000${file.size}\u0000${file.lastModified}`;
    if (pendingUpload.current?.fingerprint !== fingerprint) pendingUpload.current = { fingerprint, commandId: crypto.randomUUID() };
    const commandId = pendingUpload.current.commandId;
    startTransition(async () => {
      setMessage("Uploading private evidence…");
      try {
        const response = await fetch(`/api/tenders/${encodeURIComponent(workspace.tenderId)}/prequalification/evidence`, {
          method: "POST",
          headers: { "X-CSRF-Token": csrf, "Idempotency-Key": commandId },
          body,
        });
        const result = await response.json();
        if (!response.ok || !result.evidence?.fileVersionId) {
          if (response.status === 403 || response.status === 404 || response.status === 409 || response.status === 422) pendingUpload.current = null;
          setMessage(response.status === 403 ? "Your current role cannot upload evidence for this Tender." : response.status === 422 ? "The file or evidence category does not meet the Tender requirements." : "The evidence upload could not be completed. Check access and try again.");
          return;
        }
        pendingUpload.current = null;
        const evidence: EvidenceVersion = {
          fileVersionId: result.evidence.fileVersionId,
          filename: result.evidence.filename,
          mediaType: result.evidence.mediaType,
          evidenceKind: result.evidence.evidenceKind,
          serverRecordedAt: result.evidence.serverRecordedAt,
          expiresAt: expiresAt || null,
        };
        setWorkspace((current) => ({ ...current, evidenceVersions: [...current.evidenceVersions.filter((item) => item.fileVersionId !== evidence.fileVersionId), evidence] }));
        setSelected((current) => ({ ...current, [evidence.evidenceKind]: evidence.fileVersionId }));
        setMessage(`${evidence.filename} uploaded and selected as the exact version to submit.`);
      } catch {
        setMessage("The evidence upload could not reach the server. Try again.");
      }
    });
  }

  function onUpload(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fileInput = form.elements.namedItem("file");
    const expiryInput = form.elements.namedItem("expires_at");
    if (!(fileInput instanceof HTMLInputElement) || !fileInput.files?.[0]) { setMessage("Choose a file to upload."); return; }
    upload(fileInput.files[0], expiryInput instanceof HTMLInputElement ? expiryInput.value : "");
  }

  function submit() {
    const csrf = csrfToken();
    if (!csrf) { setMessage("Refresh the page to restore your secure session."); return; }
    const evidenceIds = workspace.requiredEvidence.map((item) => selected[item.evidenceKind]).filter((id): id is string => Boolean(id));
    if (evidenceIds.length !== requiredCount) { setMessage("Select one non-expired version for each required document before submitting."); return; }
    startTransition(async () => {
      setMessage("Submitting the selected versions for review…");
      try {
        pendingSubmissionCommand.current ??= crypto.randomUUID();
        const response = await fetch(`/api/tenders/${encodeURIComponent(workspace.tenderId)}/prequalification/submit`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf, "Idempotency-Key": pendingSubmissionCommand.current },
          body: JSON.stringify({
            expected_concurrency_version: workspace.registrationRecordVersion,
            business_version: workspace.packageBusinessVersion,
            evidence_file_version_ids: evidenceIds,
          }),
        });
        if (response.status === 202) {
          pendingSubmissionCommand.current = null;
          setMessage("Your exact evidence versions were submitted. The evaluation result will appear here when an authorized reviewer records it.");
          window.location.reload();
          return;
        }
        if (response.status === 403 || response.status === 404 || response.status === 422) pendingSubmissionCommand.current = null;
        setMessage(response.status === 403 ? "Your current role cannot submit this Tender qualification." : response.status === 409 ? "The Tender changed since this page loaded. Refresh and review the latest requirements." : response.status === 422 ? "The submission was rejected. Check that each category has one accepted, non-expired version and the deadline is still open." : "The submission could not be completed. Try again later.");
      } catch {
        setMessage("The submission could not reach the server. Try again.");
      }
    });
  }

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>Your requirements</CardTitle>
          <CardDescription>Accepted file types and due times come from the published Tender package.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-2 text-sm">
            <Badge variant="outline">Initial deadline: {new Date(workspace.deadlines.initial).toLocaleString()}</Badge>
            <Badge variant="outline">Resubmission deadline: {new Date(workspace.deadlines.resubmission).toLocaleString()}</Badge>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b text-left"><th className="py-2 pr-3">Document type</th><th className="py-2 pr-3">Accepted formats</th><th className="py-2">Exact version to submit</th></tr></thead>
              <tbody>
                {workspace.requiredEvidence.map((requirement) => {
                  const versions = workspace.evidenceVersions.filter((item) => item.evidenceKind === requirement.evidenceKind);
                  return (
                    <tr className="border-b last:border-0" key={requirement.evidenceKind}>
                      <td className="py-3 pr-3 font-medium">{requirement.evidenceKind.replaceAll(/([a-z])([A-Z])/g, "$1 $2")}</td>
                      <td className="py-3 pr-3">{requirement.acceptedMediaTypes.join(", ")}</td>
                      <td className="py-3">
                        <select className="w-full rounded-md border bg-background px-3 py-2" aria-label={`Version for ${requirement.evidenceKind}`} value={selected[requirement.evidenceKind] ?? ""} onChange={(event) => setSelected((current) => ({ ...current, [requirement.evidenceKind]: event.target.value }))}>
                          <option value="">Choose a version</option>
                          {versions.map((version) => <option key={version.fileVersionId} value={version.fileVersionId} disabled={!notExpired(version.expiresAt) || !requirement.acceptedMediaTypes.includes(version.mediaType)}>{version.filename} · {version.mediaType}{version.expiresAt ? ` · expires ${version.expiresAt}` : ""}{!notExpired(version.expiresAt) ? " · expired" : ""}</option>)}
                        </select>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="text-muted-foreground text-xs">Choose {requiredCount} exact file versions. Uploads and submissions are checked again by the API before they are saved.</p>
        </CardContent>
      </Card>

      {canMakeAttempt && (
        <Card>
          <CardHeader><CardTitle>Upload company evidence</CardTitle><CardDescription>Files are private to your company and this Tender registration.</CardDescription></CardHeader>
          <CardContent>
            <form className="grid gap-4 md:grid-cols-4" onSubmit={onUpload}>
              <label className="grid gap-2 text-sm">Document type<select className="rounded-md border bg-background px-3 py-2" value={uploadKind} onChange={(event) => setUploadKind(event.target.value)}>{workspace.requiredEvidence.map((item) => <option key={item.evidenceKind} value={item.evidenceKind}>{item.evidenceKind.replaceAll(/([a-z])([A-Z])/g, "$1 $2")}</option>)}</select></label>
              <label className="grid gap-2 text-sm">File<input className="rounded-md border px-3 py-2" type="file" name="file" accept={workspace.requiredEvidence.find((item) => item.evidenceKind === uploadKind)?.acceptedMediaTypes.join(",")} required /></label>
              <label className="grid gap-2 text-sm">Expiry date (if shown on the document)<input className="rounded-md border bg-background px-3 py-2" type="date" name="expires_at" /></label>
              <div className="flex items-end"><Button type="submit" disabled={isPending}>{isPending ? "Working…" : "Upload evidence"}</Button></div>
            </form>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader><CardTitle>Submission history</CardTitle><CardDescription>Each submitted attempt keeps the exact versions that were reviewed.</CardDescription></CardHeader>
        <CardContent className="space-y-3">
          {workspace.attempts.length === 0 ? <p className="text-muted-foreground text-sm">No submission yet. Select one version for each required document, then submit.</p> : workspace.attempts.map((attempt) => <div className="flex flex-wrap items-start justify-between gap-3 rounded-lg border p-3" key={attempt.id}><div className="space-y-1"><p className="font-medium">Attempt {attempt.attemptNumber}</p><p className="text-muted-foreground text-sm">Submitted {new Date(attempt.submittedAt).toLocaleString()}</p>{attempt.criteriaVersion !== null ? <p className="text-muted-foreground text-sm">Central criteria version {attempt.criteriaVersion}{attempt.score !== null ? ` · Score ${attempt.score}` : ""}</p> : null}{attempt.reason ? <p className="text-sm">Reviewer note: {attempt.reason}</p> : null}</div><Badge variant="secondary">{attempt.decision ?? "Awaiting review"}</Badge></div>)}
          {canMakeAttempt && <Button disabled={isPending || selectedCount !== requiredCount} onClick={submit}>{isPending ? "Submitting…" : `Submit ${selectedCount} of ${requiredCount} selected versions`}</Button>}
          {message && <p className="text-sm" role="status" aria-live="polite">{message}</p>}
          <p className="text-muted-foreground text-xs">A later attempt is available only if the API records a Fail decision and the configured resubmission window remains open.</p>
        </CardContent>
      </Card>
    </>
  );
}

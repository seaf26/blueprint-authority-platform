"use client";

import { ShortRef } from "@/components/short-ref";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { type DashboardLocale, type DashboardLocaleCopy, type dashboardMessages } from "@/lib/i18n/dashboard-locale";
import { useUnsavedDashboardNavigation } from "@/lib/hooks/use-unsaved-dashboard-navigation";
import type { ProjectDesignConceptHistoryResult } from "@/server/auth/dashboard-data.mjs";

function csrfToken(): string | null {
  const value = document.cookie.split(";").map((part) => part.trim()).find((part) => part.startsWith("blueprint-csrf="));
  if (!value) return null;
  try { return decodeURIComponent(value.slice("blueprint-csrf=".length)); } catch { return null; }
}

export function ConceptApprovalWorkspace({
  projectId,
  locale,
  timeZone,
  result,
  copy,
}: {
  projectId: string;
  locale: DashboardLocale;
  timeZone: string;
  result: ProjectDesignConceptHistoryResult;
  copy: DashboardLocaleCopy<typeof dashboardMessages.en.workspace.design.conceptApproval>;
}) {
  const router = useRouter();
  const { hasUnsavedChanges, markDirty, clearDirty } = useUnsavedDashboardNavigation(copy.leaveUnsavedConfirm);
  const fileRef = useRef<HTMLInputElement>(null);
  const [hasFile, setHasFile] = useState(false);
  const submitCommand = useRef<string | null>(null);
  const decisionCommands = useRef(new Map<string, string>());
  const [pending, setPending] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);

  async function submit() {
    if (pending || result.status !== "ready" || !result.capabilities.canSubmit) return;
    const file = fileRef.current?.files?.[0];
    if (!file || file.size < 1) { setMessage(copy.invalidFile); return; }
    const csrf = csrfToken();
    if (!csrf) { setMessage(copy.refreshSession); return; }
    submitCommand.current ??= crypto.randomUUID();
    const form = new FormData();
    form.set("command_id", submitCommand.current);
    form.set("file", file, file.name);
    setPending("submit");
    setMessage(null);
    try {
      const response = await fetch(`/api/design/projects/${encodeURIComponent(projectId)}/concepts`, {
        method: "POST", headers: { "X-CSRF-Token": csrf }, body: form,
      });
      const body = await response.json().catch(() => null);
      if (response.status === 201 || response.status === 200) {
        submitCommand.current = null;
        if (fileRef.current) fileRef.current.value = "";
        setHasFile(false);
        clearDirty("design:concept-submission");
        setMessage(copy.submitted);
        router.refresh();
      } else if (response.status === 401) setMessage(copy.refreshSession);
      else if (response.status === 409) { submitCommand.current = null; setMessage(copy.conflict); router.refresh(); }
      else if (response.status === 403 || response.status === 404) setMessage(copy.denied);
      else setMessage(copy.unavailableAction);
      void body;
    } catch { setMessage(copy.unavailableAction); }
    finally { setPending(null); }
  }

  async function decide(item: NonNullable<Extract<ProjectDesignConceptHistoryResult, { status: "ready" }>["items"][number]>, decision: "approved" | "revise") {
    if (pending || result.status !== "ready" || !result.capabilities.canDecide) return;
    const csrf = csrfToken();
    if (!csrf) { setMessage(copy.refreshSession); return; }
    const key = `${item.id}:${decision}`;
    let commandId = decisionCommands.current.get(key);
    if (!commandId) { commandId = crypto.randomUUID(); decisionCommands.current.set(key, commandId); }
    setPending(key);
    setMessage(null);
    try {
      const response = await fetch(`/api/design/projects/${encodeURIComponent(projectId)}/concepts/${encodeURIComponent(item.id)}/decisions`, {
        method: "POST", headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
        body: JSON.stringify({ command_id: commandId, business_version: item.businessVersion, file_version_id: item.fileVersionId, decision }),
      });
      if (response.status === 201 || response.status === 200) {
        decisionCommands.current.delete(key);
        setMessage(copy.decided);
        router.refresh();
      } else if (response.status === 401) setMessage(copy.refreshSession);
      else if (response.status === 409) { decisionCommands.current.delete(key); setMessage(copy.conflict); router.refresh(); }
      else if (response.status === 403 || response.status === 404) setMessage(copy.denied);
      else setMessage(copy.unavailableAction);
    } catch { setMessage(copy.unavailableAction); }
    finally { setPending(null); }
  }

  const stateLabel = (state: string) => state === "approved" ? copy.approved : state === "revise" ? copy.revise : copy.pending;
  const dateLabel = (date: string) => new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", {
    dateStyle: "medium", timeStyle: "short", timeZone,
  }).format(new Date(date));

  return (
    <Card id="design-concept-approvals" lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
      <CardHeader>
        <CardTitle>{copy.title}</CardTitle>
        <CardDescription>{copy.description}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {hasUnsavedChanges ? <p className="text-muted-foreground text-sm" role="status">{copy.unsavedStatus}</p> : null}
        {result.status !== "ready" ? <p className="rounded-md border p-3 text-sm text-muted-foreground" role="status">{result.status === "inaccessible" ? copy.denied : copy.unavailable}</p> : <>
          {result.capabilities.canSubmit ? <div className="flex flex-col gap-3 rounded-lg border p-4 sm:flex-row sm:items-end">
            <label className="grid min-w-0 flex-1 gap-2 text-sm">
              <span>{copy.uploadLabel}</span>
              <input ref={fileRef} className="file:bg-muted file:text-foreground block w-full text-sm file:me-3 file:rounded-md file:border-0 file:px-3 file:py-2" type="file" disabled={pending !== null} onChange={(event) => {
                const selected = Boolean(event.currentTarget.files?.[0]);
                submitCommand.current = selected ? crypto.randomUUID() : null;
                setHasFile(selected);
                if (selected) markDirty("design:concept-submission");
                else clearDirty("design:concept-submission");
              }} />
            </label>
            <Button disabled={pending !== null || !hasFile} onClick={submit} type="button">{pending === "submit" ? copy.submitting : copy.submit}</Button>
          </div> : <p className="text-sm text-muted-foreground">{copy.submitRequired}</p>}
          {!result.capabilities.canDecide ? <p className="text-sm text-muted-foreground">{copy.decisionRequired}</p> : null}
          {result.items.length === 0 ? <p className="rounded-md border border-dashed p-5 text-sm text-muted-foreground">{copy.empty}</p> : (
            <ol className="space-y-3">
              {result.items.map((item) => (
                <li className="rounded-lg border p-4" key={item.id}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <p className="font-medium">{copy.sequence.replace("{number}", new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB").format(item.sequence))}</p>
                      <p className="text-sm text-muted-foreground">{copy.submittedAt.replace("{date}", dateLabel(item.submittedAt))}</p>
                      <p className="text-sm" dir="auto">{item.filename}</p>
                      <p className="text-xs text-muted-foreground">{copy.fileVersion}: <ShortRef id={item.fileVersionId} /> · v{item.businessVersion}</p>
                    </div>
                    <Badge variant={item.state === "approved" ? "default" : "secondary"}>{stateLabel(item.state)}</Badge>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button onClick={() => setPreview(preview === item.id ? null : item.id)} type="button" variant="outline">{copy.preview}</Button>
                    {item.state === "pending-review" && result.capabilities.canDecide ? <>
                      <Button disabled={pending !== null} onClick={() => decide(item, "approved")} type="button">{pending === `${item.id}:approved` ? copy.savingDecision : copy.approve}</Button>
                      <Button disabled={pending !== null} onClick={() => decide(item, "revise")} type="button" variant="outline">{pending === `${item.id}:revise` ? copy.savingDecision : copy.return}</Button>
                    </> : null}
                  </div>
                  {item.linkedDrawings.length > 0 ? <div className="mt-3 space-y-1 rounded-md bg-muted/50 p-3 text-sm">
                    <p className="font-medium">{copy.linkedDrawings}</p>
                    <p className="text-muted-foreground">{copy.linkedDrawingsCount.replace("{count}", new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB").format(item.linkedDrawingCount))}</p>
                    {item.linkedDrawingsTruncated ? <p className="text-muted-foreground" role="status">{copy.linkedDrawingsTruncated.replace("{shown}", new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB").format(item.linkedDrawings.length)).replace("{count}", new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB").format(item.linkedDrawingCount))}</p> : null}
                    <ul className="space-y-1">
                      {item.linkedDrawings.map((drawing) => <li key={drawing.drawingSubmissionId}>
                        <Link className="underline underline-offset-4" href={`/dashboard/projects/${encodeURIComponent(projectId)}/design/drawings/${encodeURIComponent(drawing.drawingId)}/revisions`}>
                          {copy.linkedDrawing} <bdi dir="ltr">{drawing.revisionId}</bdi> · {copy.linkedDrawingVersion.replace("{version}", new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB").format(drawing.businessVersion))}
                        </Link>
                      </li>)}
                    </ul>
                  </div> : null}
                  {preview === item.id ? <div className="mt-4 space-y-2">
                    <iframe className="h-[min(70vh,48rem)] w-full rounded-md border bg-background" title={`${copy.preview}: ${item.filename}`} loading="lazy" sandbox="" src={`/api/design/projects/${encodeURIComponent(projectId)}/concepts/${encodeURIComponent(item.id)}/files/${encodeURIComponent(item.fileVersionId)}/content`} />
                    <a className="text-sm underline underline-offset-4" href={`/api/design/projects/${encodeURIComponent(projectId)}/concepts/${encodeURIComponent(item.id)}/files/${encodeURIComponent(item.fileVersionId)}/content`} rel="noreferrer" target="_blank">{copy.openFile}</a>
                  </div> : null}
                </li>
              ))}
            </ol>
          )}
        </>}
        {message ? <p className="text-sm text-muted-foreground" role="status">{message}</p> : null}
      </CardContent>
    </Card>
  );
}

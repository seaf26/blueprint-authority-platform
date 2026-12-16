"use client";

import { useRef, useState } from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { cn } from "cn";
import { Check, CheckCircle2, Eye, FileText, Undo2 } from "lucide-react";

import { ShortRef } from "@/components/short-ref";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useUnsavedDashboardNavigation } from "@/lib/hooks/use-unsaved-dashboard-navigation";
import { conceptReviewCopy } from "@/lib/i18n/concept-review-copy";
import type { DashboardLocale, DashboardLocaleCopy, dashboardMessages } from "@/lib/i18n/dashboard-locale";
import type { ProjectDesignConceptHistoryResult } from "@/server/auth/dashboard-data.mjs";

type ConceptItem = Extract<ProjectDesignConceptHistoryResult, { status: "ready" }>["items"][number];
type Decision = "approved" | "revise";

function csrfToken(): string | null {
  const value = document.cookie
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith("blueprint-csrf="));
  if (!value) return null;
  try {
    return decodeURIComponent(value.slice("blueprint-csrf=".length));
  } catch {
    return null;
  }
}

/**
 * Architectural concept submissions. Owner request 16 Dec 2026: it sits near the top of the Design page, the
 * latest submission leads with a clear status, the director is told when it is their turn, each decision asks
 * for confirmation, and a plain success message says what the decision unlocks.
 */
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
  const text = conceptReviewCopy[locale];
  const router = useRouter();
  const { hasUnsavedChanges, markDirty, clearDirty } = useUnsavedDashboardNavigation(copy.leaveUnsavedConfirm);
  const fileRef = useRef<HTMLInputElement>(null);
  const [hasFile, setHasFile] = useState(false);
  const submitCommand = useRef<string | null>(null);
  const decisionCommands = useRef(new Map<string, string>());
  const [pending, setPending] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<{ item: ConceptItem; decision: Decision } | null>(null);
  const numberFormat = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB");
  const dateLabel = (date: string) =>
    new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone,
    }).format(new Date(date));

  async function submit() {
    if (pending || result.status !== "ready" || !result.capabilities.canSubmit) return;
    const file = fileRef.current?.files?.[0];
    if (!file || file.size < 1) {
      setMessage(copy.invalidFile);
      return;
    }
    const csrf = csrfToken();
    if (!csrf) {
      setMessage(copy.refreshSession);
      return;
    }
    submitCommand.current ??= crypto.randomUUID();
    const form = new FormData();
    form.set("command_id", submitCommand.current);
    form.set("file", file, file.name);
    setPending("submit");
    setMessage(null);
    setSuccess(null);
    try {
      const response = await fetch(`/api/design/projects/${encodeURIComponent(projectId)}/concepts`, {
        method: "POST",
        headers: { "X-CSRF-Token": csrf },
        body: form,
      });
      if (response.status === 201 || response.status === 200) {
        submitCommand.current = null;
        if (fileRef.current) fileRef.current.value = "";
        setHasFile(false);
        clearDirty("design:concept-submission");
        setSuccess(copy.submitted);
        router.refresh();
      } else if (response.status === 401) setMessage(copy.refreshSession);
      else if (response.status === 409) {
        submitCommand.current = null;
        setMessage(copy.conflict);
        router.refresh();
      } else if (response.status === 403 || response.status === 404) setMessage(copy.denied);
      else setMessage(copy.unavailableAction);
    } catch {
      setMessage(copy.unavailableAction);
    } finally {
      setPending(null);
    }
  }

  async function decide(item: ConceptItem, decision: Decision) {
    if (pending || result.status !== "ready" || !result.capabilities.canDecide) return;
    const csrf = csrfToken();
    if (!csrf) {
      setMessage(copy.refreshSession);
      return;
    }
    const key = `${item.id}:${decision}`;
    let commandId = decisionCommands.current.get(key);
    if (!commandId) {
      commandId = crypto.randomUUID();
      decisionCommands.current.set(key, commandId);
    }
    setPending(key);
    setMessage(null);
    setSuccess(null);
    try {
      const response = await fetch(
        `/api/design/projects/${encodeURIComponent(projectId)}/concepts/${encodeURIComponent(item.id)}/decisions`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
          body: JSON.stringify({
            command_id: commandId,
            business_version: item.businessVersion,
            file_version_id: item.fileVersionId,
            decision,
          }),
        },
      );
      if (response.status === 201 || response.status === 200) {
        decisionCommands.current.delete(key);
        setSuccess(decision === "approved" ? text.doneApproved : text.doneReturned);
        router.refresh();
      } else if (response.status === 401) setMessage(copy.refreshSession);
      else if (response.status === 409) {
        decisionCommands.current.delete(key);
        setMessage(copy.conflict);
        router.refresh();
      } else if (response.status === 403 || response.status === 404) setMessage(copy.denied);
      else setMessage(copy.unavailableAction);
    } catch {
      setMessage(copy.unavailableAction);
    } finally {
      setPending(null);
    }
  }

  const ready = result.status === "ready" ? result : null;
  const items = ready ? [...ready.items].sort((a, b) => b.sequence - a.sequence) : [];
  const latest = items[0] ?? null;
  const earlier = items.slice(1);
  const canDecide = ready?.capabilities.canDecide === true;
  const canSubmit = ready?.capabilities.canSubmit === true;
  const yourTurn = latest?.state === "pending-review" && canDecide;

  let status = { label: text.statusNone, className: "text-muted-foreground" };
  if (latest?.state === "approved")
    status = { label: text.statusApproved, className: "border-success/40 bg-success-bg text-success" };
  else if (latest?.state === "revise")
    status = { label: text.statusReturned, className: "border-destructive/40 bg-destructive/10 text-destructive" };
  else if (latest) status = { label: text.statusWaiting, className: "border-warning/40 bg-warning-bg text-warning" };

  const fileHref = (item: ConceptItem) =>
    `/api/design/projects/${encodeURIComponent(projectId)}/concepts/${encodeURIComponent(item.id)}/files/${encodeURIComponent(item.fileVersionId)}/content`;
  const meta = (item: ConceptItem) =>
    text.submissionMeta
      .replace("{number}", numberFormat.format(item.sequence))
      .replace("{date}", dateLabel(item.submittedAt));

  const previewFor = (item: ConceptItem) =>
    preview === item.id ? (
      <div className="mt-4 space-y-2">
        <iframe
          className="bg-background h-[min(70vh,48rem)] w-full rounded-md border"
          title={`${copy.preview}: ${item.filename}`}
          loading="lazy"
          sandbox=""
          src={fileHref(item)}
        />
        <a className="text-sm underline underline-offset-4" href={fileHref(item)} rel="noreferrer" target="_blank">
          {copy.openFile}
        </a>
      </div>
    ) : null;

  let latestNote: { tone: string; text: string } | null = null;
  if (latest?.state === "approved" && latest.decision)
    latestNote = {
      tone: "border-success/40 bg-success-bg text-success",
      text: text.approvedNote.replace("{date}", dateLabel(latest.decision.decidedAt)),
    };
  else if (latest?.state === "revise" && latest.decision)
    latestNote = {
      tone: "border-destructive/40 bg-destructive/10",
      text: text.returnedNote.replace("{date}", dateLabel(latest.decision.decidedAt)),
    };
  else if (latest && !canDecide) latestNote = { tone: "text-muted-foreground", text: text.waitingOther };

  return (
    <Card
      id="design-concept-approvals"
      lang={locale}
      dir={locale === "ar" ? "rtl" : "ltr"}
      className={cn("scroll-mt-16", yourTurn && "border-warning/60")}
    >
      <CardHeader>
        <CardTitle>{copy.title}</CardTitle>
        <CardDescription>{copy.description}</CardDescription>
        <CardAction>
          <span className={cn("inline-flex rounded-full border px-3 py-1 text-xs font-medium", status.className)}>
            {status.label}
          </span>
        </CardAction>
      </CardHeader>
      <CardContent className="space-y-4">
        {success ? (
          <p
            role="status"
            className="border-success/40 bg-success-bg text-success flex items-start gap-2 rounded-md border px-3 py-2.5 text-sm font-medium"
          >
            <CheckCircle2 aria-hidden className="mt-0.5 size-4 shrink-0" />
            {success}
          </p>
        ) : null}
        {ready === null ? (
          <p className="text-muted-foreground rounded-md border p-3 text-sm" role="status">
            {result.status === "inaccessible" ? copy.denied : copy.unavailable}
          </p>
        ) : null}
        {ready && latest === null ? (
          <p className="text-muted-foreground rounded-md border border-dashed p-5 text-sm">{copy.empty}</p>
        ) : null}

        {latest ? (
          <section aria-label={text.latest} className="rounded-lg border p-4">
            {yourTurn ? (
              <div className="border-warning/40 bg-warning-bg mb-4 rounded-md border px-3 py-2.5 text-sm">
                <p className="text-warning font-medium">{text.yourTurn}</p>
                <p className="text-muted-foreground mt-0.5">{text.yourTurnHint}</p>
              </div>
            ) : null}
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex min-w-0 items-center gap-3">
                <span className="bg-muted flex size-10 shrink-0 items-center justify-center rounded-md">
                  <FileText aria-hidden className="size-5" />
                </span>
                <div className="min-w-0">
                  <p className="truncate font-medium" dir="auto">
                    {latest.filename}
                  </p>
                  <p className="text-muted-foreground text-xs">{meta(latest)}</p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setPreview(preview === latest.id ? null : latest.id)}
                >
                  <Eye aria-hidden />
                  {preview === latest.id ? text.closePreview : copy.preview}
                </Button>
                {yourTurn ? (
                  <>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={pending !== null}
                      onClick={() => setConfirming({ item: latest, decision: "revise" })}
                    >
                      <Undo2 aria-hidden />
                      {pending === `${latest.id}:revise` ? copy.savingDecision : copy.return}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      disabled={pending !== null}
                      onClick={() => setConfirming({ item: latest, decision: "approved" })}
                    >
                      <Check aria-hidden />
                      {pending === `${latest.id}:approved` ? copy.savingDecision : copy.approve}
                    </Button>
                  </>
                ) : null}
              </div>
            </div>
            {latestNote ? (
              <p className={cn("mt-3 rounded-md border px-3 py-2 text-sm", latestNote.tone)}>{latestNote.text}</p>
            ) : null}
            {latest.linkedDrawings.length > 0 ? (
              <div className="bg-muted/50 mt-3 space-y-1 rounded-md p-3 text-sm">
                <p className="font-medium">{copy.linkedDrawings}</p>
                <p className="text-muted-foreground">
                  {copy.linkedDrawingsCount.replace("{count}", numberFormat.format(latest.linkedDrawingCount))}
                </p>
                <ul className="space-y-1">
                  {latest.linkedDrawings.map((drawing) => (
                    <li key={drawing.drawingSubmissionId}>
                      <Link
                        className="underline underline-offset-4"
                        href={`/dashboard/projects/${encodeURIComponent(projectId)}/design/drawings/${encodeURIComponent(drawing.drawingId)}/revisions`}
                      >
                        {copy.linkedDrawing} <bdi dir="ltr">{drawing.revisionId}</bdi> ·{" "}
                        {copy.linkedDrawingVersion.replace("{version}", numberFormat.format(drawing.businessVersion))}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            <details className="text-muted-foreground mt-3 text-xs">
              <summary className="cursor-pointer">{copy.fileVersion}</summary>
              <p className="mt-1">
                <ShortRef id={latest.fileVersionId} /> · v{latest.businessVersion}
              </p>
            </details>
            {previewFor(latest)}
          </section>
        ) : null}

        {earlier.length > 0 ? (
          <details className="rounded-lg border p-4">
            <summary className="cursor-pointer text-sm font-medium">
              {text.earlier} ({numberFormat.format(earlier.length)})
            </summary>
            <ol className="mt-3 space-y-2">
              {earlier.map((item) => {
                let label = copy.pending;
                if (item.state === "approved") label = copy.approved;
                else if (item.state === "revise") label = copy.revise;
                return (
                  <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <span className="min-w-0">
                      <span className="block truncate" dir="auto">
                        {item.filename}
                      </span>
                      <span className="text-muted-foreground text-xs">{meta(item)}</span>
                    </span>
                    <span className="flex items-center gap-2">
                      <Badge variant="secondary">{label}</Badge>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setPreview(preview === item.id ? null : item.id)}
                      >
                        <Eye aria-hidden />
                        {preview === item.id ? text.closePreview : copy.preview}
                      </Button>
                    </span>
                    {previewFor(item) ? <div className="w-full">{previewFor(item)}</div> : null}
                  </li>
                );
              })}
            </ol>
          </details>
        ) : null}

        {ready && canSubmit ? (
          <div className="flex flex-col gap-3 rounded-lg border border-dashed p-4 sm:flex-row sm:items-end">
            <label className="grid min-w-0 flex-1 gap-2 text-sm">
              <span className="font-medium">{latest ? text.newSubmission : copy.uploadLabel}</span>
              <input
                ref={fileRef}
                className="file:bg-muted file:text-foreground block w-full text-sm file:me-3 file:rounded-md file:border-0 file:px-3 file:py-2"
                type="file"
                disabled={pending !== null}
                onChange={(event) => {
                  const selected = Boolean(event.currentTarget.files?.[0]);
                  submitCommand.current = selected ? crypto.randomUUID() : null;
                  setHasFile(selected);
                  if (selected) markDirty("design:concept-submission");
                  else clearDirty("design:concept-submission");
                }}
              />
            </label>
            <Button disabled={pending !== null || !hasFile} onClick={submit} type="button">
              {pending === "submit" ? copy.submitting : copy.submit}
            </Button>
          </div>
        ) : null}
        {hasUnsavedChanges ? (
          <p className="text-muted-foreground text-sm" role="status">
            {copy.unsavedStatus}
          </p>
        ) : null}
        {message ? (
          <p className="text-destructive text-sm" role="alert">
            {message}
          </p>
        ) : null}
      </CardContent>

      <Dialog open={confirming !== null} onOpenChange={(open) => !open && setConfirming(null)}>
        <DialogContent lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
          <DialogHeader>
            <DialogTitle>{text.confirmTitle}</DialogTitle>
            <DialogDescription>
              {confirming?.decision === "approved" ? text.confirmApprove : text.confirmReturn}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setConfirming(null)}>
              {text.cancel}
            </Button>
            <Button
              type="button"
              variant={confirming?.decision === "revise" ? "destructive" : "default"}
              onClick={() => {
                if (!confirming) return;
                const { item, decision } = confirming;
                setConfirming(null);
                void decide(item, decision);
              }}
            >
              {confirming?.decision === "revise" ? copy.return : copy.approve}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

"use client";

import { useRef, useState, useTransition } from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, TriangleAlert } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { interpolate, type DashboardLocale, type DashboardLocaleCopy, type dashboardMessages } from "@/lib/i18n/dashboard-locale";
import {
  commandForUnfreezeIntent,
  isTerminalUnfreezeResponse,
  unfreezeIntent,
} from "@/lib/design-unfreeze-retry.mjs";
import type { ProjectDesignTenderReadinessResult } from "@/server/auth/dashboard-data.mjs";
import { useUnsavedDashboardNavigation } from "@/lib/hooks/use-unsaved-dashboard-navigation";
import { freezeBlockerCopy } from "@/lib/i18n/freeze-blocker-copy";

function csrfToken(): string | null {
  const cookie = document.cookie
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith("blueprint-csrf="));
  if (!cookie) return null;

  try {
    return decodeURIComponent(cookie.slice("blueprint-csrf=".length));
  } catch {
    return null;
  }
}

export function DisciplineReadiness({
  projectId,
  result,
  locale,
  copy,
}: {
  projectId: string;
  result: ProjectDesignTenderReadinessResult;
  locale: DashboardLocale;
  copy: DashboardLocaleCopy<typeof dashboardMessages.en.workspace.design.disciplineReadiness>;
}) {
  const router = useRouter();
  const { hasUnsavedChanges, markDirty, clearDirty } = useUnsavedDashboardNavigation(copy.leaveUnsavedConfirm);
  const dirtyKey = `design-discipline-unfreeze-${projectId}`;
  // "Working…" covers only the freeze/reopen request itself. The page refresh that follows runs in its own
  // transition, so a slow refresh can no longer leave the buttons stuck after the server has confirmed the change.
  const [pending, setPending] = useState(false);
  const [, startRefresh] = useTransition();
  // Confirmed results shown at once, until the refreshed page data arrives.
  const [confirmedStates, setConfirmedStates] = useState<{ result: ProjectDesignTenderReadinessResult; states: Record<string, "frozen" | "open"> }>({ result, states: {} });
  const confirmed = confirmedStates.result === result ? confirmedStates.states : {};

  function refreshPage() {
    startRefresh(() => router.refresh());
  }

  function confirmState(discipline: string, state: "frozen" | "open") {
    setConfirmedStates({ result, states: { ...confirmed, [discipline]: state } });
  }
  const [message, setMessage] = useState<string | null>(null);
  const unfreezeCommand = useRef<{ intent: string; commandId: string } | null>(null);
  const [freezeTarget, setFreezeTarget] = useState<{
    discipline: string;
    recordId: string;
    businessVersion: number;
    concurrencyVersion: number;
  } | null>(null);
  const [unfreezeTarget, setUnfreezeTarget] = useState<{
    discipline: string;
    recordId: string;
    businessVersion: number;
    concurrencyVersion: number;
  } | null>(null);
  const [unfreezeReason, setUnfreezeReason] = useState("");
  const [confirmDiscardUnfreeze, setConfirmDiscardUnfreeze] = useState(false);
  const [blockers, setBlockers] = useState<
    Array<{ type: string; drawingId: string; drawingNumber: string; commentId?: string; status: string }>
  >([]);
  const [blockedDiscipline, setBlockedDiscipline] = useState<string | null>(null);
  const why = freezeBlockerCopy[locale];

  function closeUnfreeze() {
    clearDirty(dirtyKey);
    setUnfreezeTarget(null);
    if (unfreezeCommand.current === null) setUnfreezeReason("");
  }

  function requestCloseUnfreeze() {
    if (pending) return;
    if (unfreezeReason) {
      setConfirmDiscardUnfreeze(true);
      return;
    }
    closeUnfreeze();
  }

  function disciplineLabel(discipline: string): string {
    return copy.disciplines[discipline as keyof typeof copy.disciplines] ?? discipline;
  }

  function blockerStatusLabel(status: string): string {
    return copy.blockerStates[status as keyof typeof copy.blockerStates] ?? status;
  }

  /** Plain reason, who acts, and where to go for one freeze blocker. */
  function blockerHelp(blocker: { type: string; drawingId: string; commentId?: string | null; status: string; revisionId?: string | null }) {
    const base = `/dashboard/projects/${encodeURIComponent(projectId)}/design`;
    if (blocker.type === "major-comment-not-closed") {
      return {
        reason: interpolate(why.majorComment, { status: blockerStatusLabel(blocker.status).toLowerCase() }),
        href: blocker.commentId ? `${base}/comments/${encodeURIComponent(blocker.commentId)}` : `${base}/drawings/${encodeURIComponent(blocker.drawingId)}/revisions`,
        label: blocker.commentId ? why.openComment : why.openDrawing,
      };
    }
    const reason =
      blocker.status === "pending-ceo-approval"
        ? why.waitingCeo
        : blocker.status === "rejected"
          ? why.rejected
          : ["missing", "draft", "awaiting_evidence"].includes(blocker.status)
            ? why.notSubmitted
            : why.inReview;
    return {
      reason,
      href: `${base}/drawings/${encodeURIComponent(blocker.drawingId)}/revisions${blocker.revisionId ? `#revision-${encodeURIComponent(blocker.revisionId)}` : ""}`,
      label: why.openDrawing,
    };
  }

  function blockerRow(blocker: { type: string; drawingId: string; drawingNumber: string; commentId?: string | null; status: string; revisionId?: string | null }) {
    const help = blockerHelp(blocker);
    return (
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="min-w-0 flex-1">
          <span className="font-medium" dir="ltr">{blocker.drawingNumber}</span>
          {" · "}
          <span dir="auto">{help.reason}</span>
        </p>
        <Button asChild size="sm" variant="outline">
          <Link href={help.href}>
            {help.label}
            <ArrowRight aria-hidden className="rtl:rotate-180" />
          </Link>
        </Button>
      </div>
    );
  }

  function readinessReasonLabel(type: string): string {
    switch (type) {
      case "package-missing":
        return copy.reasonPackageMissing;
      case "package-not-frozen":
        return copy.reasonPackageNotFrozen;
      case "freeze-record-missing":
        return copy.reasonFreezeRecordMissing;
      case "freeze-conditions-blocked":
        return copy.reasonFreezeConditionsBlocked;
      case "freeze-snapshot-stale":
        return copy.reasonFreezeSnapshotStale;
      default:
        return type;
    }
  }

  async function freeze(discipline: string, recordId: string, businessVersion: number, concurrencyVersion: number) {
    const csrf = csrfToken();
    if (!csrf) {
      setMessage(copy.refreshSession);
      return;
    }
    setMessage(null);
    setBlockers([]);
    setPending(true);
    try {
      const response = await fetch(
        `/api/design/projects/${encodeURIComponent(projectId)}/disciplines/${encodeURIComponent(discipline)}/freeze`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
          body: JSON.stringify({
            record_id: recordId,
            business_version: businessVersion,
            concurrency_version: concurrencyVersion,
          }),
        },
      );
      const body = await response.json().catch(() => null);
      if (response.status === 201 && body?.status === "frozen") {
        setMessage(interpolate(copy.frozen, { discipline: disciplineLabel(discipline) }));
        confirmState(discipline, "frozen");
        refreshPage();
      } else if (body?.status === "blocked") {
        setBlockedDiscipline(discipline);
        const items = Array.isArray(body.blockers) ? body.blockers : [];
        setBlockers(
          items.filter(
            (
              item: unknown,
            ): item is {
              type: string;
              drawingId: string;
              drawingNumber: string;
              commentId?: string;
              status: string;
            } =>
              !!item &&
              typeof item === "object" &&
              "type" in item &&
              typeof item.type === "string" &&
              "drawingNumber" in item &&
              typeof item.drawingNumber === "string" &&
              "drawingId" in item &&
              typeof item.drawingId === "string" &&
              "status" in item &&
              typeof item.status === "string",
          ),
        );
      } else if (response.status === 422) {
        setMessage(copy.invalidFreeze);
      } else if (response.status === 409) {
        setMessage(copy.changedFreeze);
        refreshPage();
      } else if (response.status === 401) {
        setMessage(copy.sessionExpired);
      } else if (response.status === 403 || response.status === 404) {
        setMessage(copy.deniedFreeze);
      } else {
        setMessage(copy.failedFreeze);
      }
    } catch {
      setMessage(copy.networkFreeze);
    } finally {
      setPending(false);
    }
  }

  async function unfreeze() {
    if (!unfreezeTarget) return;
    const { discipline, recordId, businessVersion, concurrencyVersion } = unfreezeTarget;
    const reason = unfreezeReason;
    if (reason.trim().length === 0 || reason.length > 2000) {
      setMessage(copy.invalidReason);
      return;
    }
    const csrf = csrfToken();
    if (!csrf) {
      setMessage(copy.refreshSession);
      return;
    }
    setMessage(null);
    setBlockers([]);
    const intent = unfreezeIntent({
      projectId,
      discipline,
      recordId,
      businessVersion,
      concurrencyVersion,
      reason: reason.trim(),
    });
    const command = commandForUnfreezeIntent(unfreezeCommand.current, intent);
    unfreezeCommand.current = command;
    setPending(true);
    try {
      const response = await fetch(
        `/api/design/projects/${encodeURIComponent(projectId)}/disciplines/${encodeURIComponent(discipline)}/unfreeze`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
          body: JSON.stringify({
            record_id: recordId,
            business_version: businessVersion,
            concurrency_version: concurrencyVersion,
            reason: reason.trim(),
            command_id: command.commandId,
          }),
        },
      );
      const body = await response.json().catch(() => null);
      if (isTerminalUnfreezeResponse(response.status) && unfreezeCommand.current?.commandId === command.commandId)
        unfreezeCommand.current = null;
      if (response.status === 201 && body?.status === "unfrozen") {
        setMessage(interpolate(copy.reopened, { discipline: disciplineLabel(discipline) }));
        setUnfreezeTarget(null);
        setUnfreezeReason("");
        clearDirty(dirtyKey);
        confirmState(discipline, "open");
        refreshPage();
      } else if (response.status === 422) {
        setMessage(copy.invalidUnfreeze);
      } else if (response.status === 409) {
        setMessage(copy.changedUnfreeze);
        refreshPage();
      } else if (response.status === 401) {
        setMessage(copy.sessionExpired);
      } else if (response.status === 403 || response.status === 404) {
        setMessage(copy.deniedUnfreeze);
      } else {
        setMessage(copy.failedUnfreeze);
      }
    } catch {
      setMessage(copy.networkUnfreeze);
    } finally {
      setPending(false);
    }
  }

  function readinessContent() {
    if (result.status === "inaccessible") {
      return (
        <p role="status" className="text-muted-foreground text-sm">
          {copy.inaccessible}
        </p>
      );
    }
    if (result.status !== "ready") {
      return (
        <p role="status" className="text-muted-foreground text-sm">
          {copy.unavailable}
        </p>
      );
    }

    return (
      <>
        <p className="text-sm" role="status">
          {result.ready
            ? copy.allReady
            : interpolate(result.missing.length === 1 ? copy.missingOne : copy.missingOther, {
                count: new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB").format(result.missing.length),
              })}
        </p>
        <ul className="divide-y rounded-md border">
          {result.packages.map((item) => {
            const canFreeze = result.freezeAllowedDisciplines.includes(item.discipline);
            const canUnfreeze = result.unfreezeAllowedDisciplines.includes(item.discipline);
            const readinessBlocker = result.blockers.find((blocker) => blocker.discipline === item.discipline);
            const confirmedState = confirmed[item.discipline];
            const frozen = confirmedState !== undefined
              ? confirmedState === "frozen"
              : item.state === "frozen" && !result.missing.includes(item.discipline);
            const stale = confirmedState === undefined && item.state === "frozen" && result.missing.includes(item.discipline);
            let statusLabel = copy.statuses.open;
            if (frozen) statusLabel = copy.statuses.frozen;
            else if (stale) statusLabel = copy.statuses.needsReview;
            else if (item.state === null) statusLabel = copy.statuses.notConfigured;

            return (
              <li className="flex flex-wrap items-center justify-between gap-3 px-4 py-3" key={item.discipline}>
                <div className="flex items-center gap-3">
                  <span className="font-medium">{disciplineLabel(item.discipline)}</span>
                  <Badge variant={frozen ? "default" : "secondary"}>{statusLabel}</Badge>
                </div>
                {!frozen &&
                canFreeze &&
                item.recordId !== null &&
                item.businessVersion !== null &&
                item.concurrencyVersion !== null ? (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={pending}
                    onClick={() => {
                      if (item.recordId === null || item.businessVersion === null || item.concurrencyVersion === null)
                        return;
                      setMessage(null);
                      setFreezeTarget({
                        discipline: item.discipline,
                        recordId: item.recordId,
                        businessVersion: item.businessVersion,
                        concurrencyVersion: item.concurrencyVersion,
                      });
                    }}
                  >
                    {pending ? copy.working : copy.freezeButton}
                  </Button>
                ) : null}
                {frozen && canUnfreeze && item.recordId !== null && item.businessVersion !== null && item.concurrencyVersion !== null ? (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={pending}
                    onClick={() => {
                      if (item.recordId === null || item.businessVersion === null || item.concurrencyVersion === null)
                        return;
                      if (unfreezeCommand.current === null) setUnfreezeReason("");
                      setMessage(null);
                      setUnfreezeTarget({
                        discipline: item.discipline,
                        recordId: item.recordId,
                        businessVersion: item.businessVersion,
                        concurrencyVersion: item.concurrencyVersion,
                      });
                    }}
                  >
                    {pending ? copy.working : copy.reopenButton}
                  </Button>
                ) : null}
                {readinessBlocker ? (
                  <div className="basis-full space-y-3 border-t pt-3 text-sm">
                    <p className="font-medium">{copy.readinessDetails}</p>
                    <ul className="space-y-3">
                      {readinessBlocker.reasons.map((reason, reasonIndex) => (
                        <li className="space-y-2" key={`${item.discipline}-${reason.type}-${reasonIndex}`}>
                          <p>{readinessReasonLabel(reason.type)}</p>
                          {reason.blockers?.length ? (
                            <ul className="space-y-2 ps-4 text-muted-foreground">
                              {reason.blockers.map((blocker) => (
                                <li key={`${blocker.drawingId}-${blocker.type}-${blocker.type === "major-comment-not-closed" ? blocker.commentId : "revision"}`}>
                                  {blockerRow(
                                      blocker.type === "drawing-not-approved"
                                        ? { type: blocker.type, drawingId: blocker.drawingId, drawingNumber: blocker.drawingNumber, status: blocker.currentRevisionStatus, revisionId: blocker.currentRevisionId }
                                        : { type: blocker.type, drawingId: blocker.drawingId, drawingNumber: blocker.drawingNumber, status: blocker.commentState, commentId: blocker.commentId },
                                  )}
                                  <details className="ms-2 inline-block text-xs text-muted-foreground">
                                    <summary className="cursor-pointer">{copy.fileReference}</summary>
                                    <span className="mt-1 block break-all" dir="ltr">
                                      {copy.drawingRecord}: {blocker.drawingId}
                                      {blocker.type === "drawing-not-approved" && blocker.currentRevisionId
                                        ? ` · ${copy.currentRevision}: ${blocker.currentRevisionId}`
                                        : null}
                                      {blocker.type === "major-comment-not-closed" && blocker.commentId
                                        ? ` · ${copy.commentRecord}: ${blocker.commentId}`
                                        : null}
                                    </span>
                                  </details>
                                </li>
                              ))}
                            </ul>
                          ) : null}
                          {(["frozenSnapshot", "currentSnapshot"] as const).map((snapshotType) => {
                            const snapshot = reason[snapshotType];
                            if (!snapshot) return null;
                            const label = snapshotType === "frozenSnapshot" ? copy.frozenSnapshot : copy.currentSnapshot;
                            return (
                              <div className="space-y-1" key={snapshotType}>
                                <p className="text-muted-foreground">{label}</p>
                                {snapshot.length === 0 ? (
                                  <p className="text-muted-foreground">{copy.snapshotEmpty}</p>
                                ) : (
                                  <ul className="space-y-1 text-xs text-muted-foreground">
                                    {snapshot.map((revision) => (
                                      <li className="break-all" key={`${revision.drawingId}-${revision.revisionId}`} dir="ltr">
                                        {interpolate(copy.businessVersion, { version: revision.businessVersion })}
                                        <details className="mt-1">
                                          <summary className="cursor-pointer">{copy.fileReference}</summary>
                                          <span className="block break-all" dir="ltr">
                                            {copy.drawingRecord}: {revision.drawingId} · {copy.revisionRecord}: {revision.revisionId} · {copy.fileVersion}: {revision.fileVersionId}
                                          </span>
                                        </details>
                                      </li>
                                    ))}
                                  </ul>
                                )}
                              </div>
                            );
                          })}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      </>
    );
  }

  return (
    <Card lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
      <CardHeader>
        <CardTitle>{copy.title}</CardTitle>
        <CardDescription>{copy.description}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {readinessContent()}
        {message ? (
          <p role="status" aria-live="polite" className="text-sm">
            {message}
          </p>
        ) : null}
        {blockers.length > 0 ? (
          <div
            className="space-y-3 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100"
            role="alert"
          >
            <p className="flex items-center gap-2 font-semibold">
              <TriangleAlert aria-hidden className="size-4 shrink-0" />
              {interpolate(why.title, { discipline: blockedDiscipline ? disciplineLabel(blockedDiscipline) : "" })}
            </p>
            <p>{why.intro}</p>
            <ul className="space-y-2" aria-label={copy.blockersLabel}>
              {blockers.map((blocker) => (
                <li className="rounded-md border border-amber-200 bg-background/70 p-2.5 text-foreground dark:border-amber-900" key={`${blocker.drawingId}-${blocker.commentId ?? blocker.type}`}>
                  {blockerRow(blocker)}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </CardContent>
      <Dialog
        open={freezeTarget !== null}
        onOpenChange={(open) => !open && !pending && setFreezeTarget(null)}
      >
        <DialogContent lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>{copy.freezeButton}</DialogTitle>
            <DialogDescription>
              {freezeTarget
                ? interpolate(copy.confirmFreeze, { discipline: disciplineLabel(freezeTarget.discipline) })
                : copy.confirmFreeze}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" disabled={pending} onClick={() => setFreezeTarget(null)}>
              {copy.cancel}
            </Button>
            <Button
              type="button"
              disabled={pending || freezeTarget === null}
              onClick={() => {
                if (freezeTarget === null) return;
                const target = freezeTarget;
                setFreezeTarget(null);
                void freeze(target.discipline, target.recordId, target.businessVersion, target.concurrencyVersion);
              }}
            >
              {pending ? copy.working : copy.freezeButton}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      <Dialog
        open={unfreezeTarget !== null}
        onOpenChange={(open) => !open && requestCloseUnfreeze()}
      >
        <DialogContent lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} showCloseButton={false}>
          <form
            className="grid gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              void unfreeze();
            }}
          >
            <DialogHeader>
              <DialogTitle>{copy.reopenButton}</DialogTitle>
              <DialogDescription>
                {unfreezeTarget
                  ? interpolate(copy.confirmUnfreeze, { discipline: disciplineLabel(unfreezeTarget.discipline) })
                  : copy.confirmUnfreeze}
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-2">
              <label className="text-sm font-medium" htmlFor="design-unfreeze-reason">
                {copy.unfreezeReasonLabel}
              </label>
              <Textarea
                id="design-unfreeze-reason"
                autoFocus
                required
                maxLength={2000}
                value={unfreezeReason}
                onChange={(event) => {
                  const value = event.target.value;
                  setUnfreezeReason(value);
                  if (value) markDirty(dirtyKey);
                  else clearDirty(dirtyKey);
                }}
                aria-invalid={unfreezeReason.length > 0 && unfreezeReason.trim().length === 0}
                aria-describedby="design-unfreeze-reason-count"
                disabled={pending}
                rows={4}
              />
              {hasUnsavedChanges ? <p className="text-muted-foreground text-xs" role="status">{copy.unsavedChanges}</p> : null}
              <p id="design-unfreeze-reason-count" className="text-end text-xs text-muted-foreground">
                {interpolate(copy.reasonCount, {
                  count: new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB").format(unfreezeReason.length),
                })}
              </p>
            </div>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button
                type="button"
                variant="outline"
                disabled={pending}
                onClick={requestCloseUnfreeze}
              >
                {copy.cancel}
              </Button>
              <Button type="submit" disabled={pending || unfreezeReason.trim().length === 0}>
                {pending ? copy.working : copy.confirmReopen}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
      <AlertDialog open={confirmDiscardUnfreeze} onOpenChange={setConfirmDiscardUnfreeze}>
        <AlertDialogContent lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
          <AlertDialogHeader>
            <AlertDialogTitle>{copy.unsavedChanges}</AlertDialogTitle>
            <AlertDialogDescription>{copy.leaveUnsavedConfirm}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{copy.cancel}</AlertDialogCancel>
            <AlertDialogAction onClick={closeUnfreeze}>{copy.discardReason}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}

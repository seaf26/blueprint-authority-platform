import Link from "next/link";

import { Fold } from "@/components/app/fold";
import { ShortRef } from "@/components/short-ref";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { type DashboardLocale, dashboardMessages } from "@/lib/i18n/dashboard-locale";
import { drawingWorkspaceCopy } from "@/lib/i18n/drawing-workspace-copy";
import type {
  DesignComment,
  DesignDrawingApprovers,
  ProjectDesignDrawingRevision,
} from "@/server/auth/dashboard-data.mjs";

import { commentPinsFor } from "./comment-pins";
import { DecisionControls } from "./decision-controls";
import { DesignRevisionEvidencePreview } from "./evidence-preview";
import { EvidenceUploadForm } from "./evidence-upload-form";
import { RaiseDesignCommentForm } from "./raise-comment-form";
import { DesignRevisionComparison } from "./revision-comparison";
import { RevisionHashLink } from "./revision-hash-link";
import { RevisionReservationForm } from "./revision-reservation-form";
import { DesignRevisionSiteTools } from "./revision-site-tools";
import { DrawingSheetDetails, type DrawingSheetDetailsValue } from "./sheet-details";
import { SubmissionControls } from "./submission-controls";
import { ApprovalSteps, ReviewThread, RevisionStack } from "./workspace-parts";

// The design drawing workspace (owner, 10 Dec 2026: "Yes, rebuild it", after the Stitch "S04 Structural Drawing
// Detail" screen). One page: approval steps on top, the drawing in the middle with the person's next step under it,
// the revision list and the review comments beside it, comparison and audit details below.

export type WorkspaceComments =
  | { status: "ready"; comments: DesignComment[] }
  | { status: "hidden" }
  | { status: "unavailable" };

export function DrawingWorkspace({
  locale,
  timeZone,
  projectId,
  drawingId,
  canSubmit,
  approvers,
  revisions,
  selectedRevisionId,
  basePath,
  comments,
  sheet = null,
}: {
  locale: DashboardLocale;
  timeZone: string;
  projectId: string;
  drawingId: string;
  canSubmit: boolean;
  /** Who sends, receives, signs off and approves this drawing (owner request 16 Dec 2026). */
  approvers?: DesignDrawingApprovers;
  revisions: ProjectDesignDrawingRevision[];
  selectedRevisionId: string | null;
  /** The page's own path with any scope query, used to build the revision links. */
  basePath: string;
  comments: WorkspaceComments;
  /** The drawing's optional sheet details and record version, from the drawing register; null when not loaded. */
  sheet?: (DrawingSheetDetailsValue & { recordVersion: number }) | null;
}) {
  const copy = dashboardMessages[locale].workspace.design.revisionHistory;
  const text = drawingWorkspaceCopy[locale];
  const intlLocale = locale === "ar" ? "ar-EG" : "en-GB";
  const formatDateTime = (value: string) => {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return value;
    try {
      return new Intl.DateTimeFormat(intlLocale, { dateStyle: "medium", timeStyle: "short", timeZone }).format(date);
    } catch {
      return new Intl.DateTimeFormat(intlLocale, { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }).format(
        date,
      );
    }
  };
  const relative = (value: string) => {
    const seconds = Math.round((new Date(value).getTime() - Date.now()) / 1000);
    if (Number.isNaN(seconds)) return value;
    if (Math.abs(seconds) < 60) return text.justNow;
    const units: [Intl.RelativeTimeFormatUnit, number][] = [
      ["minute", 60],
      ["hour", 3600],
      ["day", 86400],
    ];
    const rtf = new Intl.RelativeTimeFormat(intlLocale, { numeric: "auto" });
    for (const [unit, size] of [...units].reverse()) {
      if (Math.abs(seconds) >= size) {
        // Older than a week reads better as a date.
        if (unit === "day" && Math.abs(seconds) > 7 * 86400) return formatDateTime(value);
        return rtf.format(Math.round(seconds / size), unit);
      }
    }
    return rtf.format(Math.round(seconds / 60), "minute");
  };
  const statusLabel = (revision: ProjectDesignDrawingRevision) =>
    ({
      awaiting_evidence: copy.awaitingEvidence,
      draft: copy.draft,
      submitted: copy.submitted,
      "pending-ceo-approval": copy.pendingApproval,
      approved: copy.approved,
      rejected: copy.rejected,
      frozen: copy.frozen,
    })[revision.status] ?? copy.unknown;

  // The revision people came for: the one asked for in the link, else the newest.
  const revision =
    revisions.find((candidate) => candidate.revisionId === selectedRevisionId) ?? revisions[revisions.length - 1];
  const joiner = basePath.includes("?") ? "&" : "?";
  const hrefFor = (revisionId: string) => `${basePath}${joiner}revision=${encodeURIComponent(revisionId)}`;
  const revisionCodes = new Map(revisions.map((candidate) => [candidate.revisionId, candidate.revisionCode]));
  // Reviewers' comments pinned on the revision being viewed (C1, C2, ... in the list and on the drawing).
  const commentPins =
    comments.status === "ready"
      ? commentPinsFor(
          comments.comments.filter((comment) => comment.drawingId === drawingId),
          revision.revisionId,
          text.pins.label,
        )
      : [];
  const { technicalSignoff, ceoDecision } = revision.decisionHistory;
  const hasNextStep =
    revision.status === "awaiting_evidence" ||
    revision.status === "submitted" ||
    revision.status === "pending-ceo-approval" ||
    (revision.status === "draft" && canSubmit && revision.fileVersionId !== null);

  return (
    <div className="grid gap-6">
      <RevisionHashLink
        basePath={basePath}
        selectedId={revision.revisionId}
        revisionIds={revisions.map((candidate) => candidate.revisionId)}
      />
      <div className="flex flex-wrap items-end justify-between gap-4">
        <ApprovalSteps revision={revision} copy={text} formatDate={formatDateTime} approvers={approvers} />
        {revisions.filter((candidate) => candidate.fileVersionId).length > 1 ? (
          <Button asChild variant="outline" size="sm">
            <a href="#compare">{text.compare}</a>
          </Button>
        ) : null}
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,22rem)]">
        <div className="grid min-w-0 gap-6">
          <Card id={`revision-${revision.revisionId}`} className="scroll-mt-16">
            <CardHeader>
              <CardTitle className="flex flex-wrap items-center gap-2">
                {text.drawingTitle}
                <Badge variant="outline" dir="ltr">
                  {revision.revisionCode}
                </Badge>
              </CardTitle>
              <CardAction>
                <Badge variant="secondary">{statusLabel(revision)}</Badge>
              </CardAction>
            </CardHeader>
            <CardContent className="grid gap-4">
              {revision.fileVersionId ? (
                <DesignRevisionEvidencePreview
                  key={revision.revisionId}
                  projectId={projectId}
                  drawingId={drawingId}
                  revisionId={revision.revisionId}
                  revisionCode={revision.revisionCode}
                  revisionStatusLabel={statusLabel(revision)}
                  hideStatus
                  autoOpen
                  downloadOnly={revision.viewerAvailable === true}
                  locale={locale}
                  copy={copy}
                />
              ) : (
                <p className="text-muted-foreground rounded-lg border border-dashed p-8 text-center text-sm">
                  {text.noFileHelp}
                </p>
              )}
              {revision.fileVersionId ? (
                <DesignRevisionSiteTools
                  key={`tools-${revision.revisionId}`}
                  projectId={projectId}
                  drawingId={drawingId}
                  revisionId={revision.revisionId}
                  revisionCode={revision.revisionCode}
                  locale={locale}
                  viewerAvailable={revision.viewerAvailable === true}
                  viewerCopy={copy.viewer}
                  notesCopy={copy.siteNotes}
                  commentPins={commentPins}
                  canRaiseComment={revision.canRaiseComment === true}
                  timeZone={timeZone}
                  pinCopy={text.pins}
                />
              ) : null}
              {revision.supersedesRevisionId || revision.supersededBy ? (
                <p className="text-muted-foreground flex flex-wrap gap-x-4 gap-y-1 text-sm">
                  {revision.supersedesRevisionId ? (
                    <span>
                      {copy.supersedesRevision}:{" "}
                      <Link className="underline" href={hrefFor(revision.supersedesRevisionId)} scroll={false}>
                        {revisionCodes.get(revision.supersedesRevisionId) ?? (
                          <ShortRef id={revision.supersedesRevisionId} />
                        )}
                      </Link>
                    </span>
                  ) : null}
                  {revision.supersededBy ? (
                    <span>
                      {copy.supersededBy}:{" "}
                      <Link className="underline" href={hrefFor(revision.supersededBy.revisionId)} scroll={false}>
                        {revision.supersededBy.revisionCode}
                      </Link>
                    </span>
                  ) : null}
                </p>
              ) : null}
              {sheet ? (
                <DrawingSheetDetails
                  projectId={projectId}
                  drawingId={drawingId}
                  recordVersion={sheet.recordVersion}
                  value={sheet}
                  canEdit={canSubmit}
                  copy={text.sheetDetails}
                />
              ) : null}
              {ceoDecision?.reason ? (
                <p className="bg-muted/40 rounded-md border px-3 py-2 text-sm">
                  {copy.rejectionReason}: <span dir="auto">{ceoDecision.reason}</span>
                </p>
              ) : null}
            </CardContent>
          </Card>

          {hasNextStep ? (
            <Card>
              <CardHeader>
                <CardTitle>
                  {(revision.status === "pending-ceo-approval" ? text.decisionTitle : text.actionsTitle).replace(
                    "{code}",
                    revision.revisionCode,
                  )}
                </CardTitle>
              </CardHeader>
              <CardContent className="grid gap-3">
                <SubmissionControls
                  projectId={projectId}
                  drawingId={drawingId}
                  revision={revision}
                  canSubmit={canSubmit}
                  copy={copy.submissionControls}
                />
                {revision.status === "awaiting_evidence" ? (
                  <EvidenceUploadForm
                    projectId={projectId}
                    drawingId={drawingId}
                    revisionId={revision.revisionId}
                    locale={locale}
                    copy={dashboardMessages[locale].workspace.design.revisionEvidenceUpload}
                  />
                ) : (
                  <DecisionControls
                    projectId={projectId}
                    drawingId={drawingId}
                    revision={revision}
                    canApproveCeo={revision.canApproveCeo}
                    canRejectCeo={revision.canRejectCeo}
                    locale={locale}
                    copy={copy.decisionControls}
                    waitingForSignoff={text.waitingForSignoff}
                    notSentToOwner={{
                      text: text.notSentToOwner.replace("{code}", revision.revisionCode),
                      linkLabel: text.openTransmittals,
                      href: `/dashboard/projects/${encodeURIComponent(projectId)}/design/transmittals`,
                    }}
                  />
                )}
              </CardContent>
            </Card>
          ) : null}
        </div>

        <aside className="grid min-w-0 gap-6" aria-label={text.moreTitle}>
          <RevisionStack
            revisions={revisions}
            selectedId={revision.revisionId}
            hrefFor={hrefFor}
            statusLabel={statusLabel}
            copy={text}
            formatDate={formatDateTime}
            locale={locale}
          />
          <ReviewThread
            projectId={projectId}
            drawingId={drawingId}
            selectedRevisionId={revision.revisionId}
            revisionCodes={revisionCodes}
            comments={comments}
            copy={text}
            relative={relative}
            pinLabels={new Map(commentPins.map((pin) => [pin.id, pin.label]))}
          >
            {revision.canRaiseComment ? (
              <RaiseDesignCommentForm
                projectId={projectId}
                drawingId={drawingId}
                revisionId={revision.revisionId}
                locale={locale}
                timeZone={timeZone}
              />
            ) : null}
          </ReviewThread>
        </aside>
      </div>

      <div id="compare" className="scroll-mt-16">
        <DesignRevisionComparison projectId={projectId} drawingId={drawingId} revisions={revisions} locale={locale} />
      </div>

      {/* UX plan step 4 (owner request 11 Dec 2026): the designer who may submit revisions sees the new-revision form
          open; for everyone else it stays folded. */}
      {canSubmit ? (
        // The form carries its own heading.
        <section id="new-revision" className="bg-card scroll-mt-16 rounded-xl border p-4">
          <RevisionReservationForm
            projectId={projectId}
            drawingId={drawingId}
            revisions={revisions}
            locale={locale}
            copy={copy.revisionReservation}
          />
        </section>
      ) : (
        <Fold id="new-revision" title={copy.revisionReservation.title}>
          <RevisionReservationForm
            projectId={projectId}
            drawingId={drawingId}
            revisions={revisions}
            locale={locale}
            copy={copy.revisionReservation}
          />
        </Fold>
      )}

      {/* Account and record references: kept for audit, out of the way. */}
      <details className="text-muted-foreground text-xs">
        <summary className="cursor-pointer">{copy.technicalDetails}</summary>
        <div className="mt-2 grid gap-1">
          <span>
            {copy.revision} <bdi dir="ltr">{revision.revisionCode}</bdi> · {copy.created}:{" "}
            {formatDateTime(revision.createdAt)} · {copy.record}: v{revision.recordVersion}
          </span>
          {technicalSignoff ? (
            <span>
              {copy.technicalSignoff}: {copy.signedBy} <ShortRef id={technicalSignoff.signedByCustomerAccountId} /> ·{" "}
              {copy.record} <ShortRef id={technicalSignoff.recordId} /> · {copy.sourceBusinessVersion}{" "}
              {technicalSignoff.sourceBusinessVersion} · {copy.resultBusinessVersion}{" "}
              {technicalSignoff.resultBusinessVersion}
            </span>
          ) : null}
          {ceoDecision ? (
            <span>
              {copy.ceoDecision}: {copy.decidedBy} <ShortRef id={ceoDecision.decidedByCustomerAccountId} /> ·{" "}
              {copy.record} <ShortRef id={ceoDecision.recordId} /> · {copy.sourceBusinessVersion}{" "}
              {ceoDecision.sourceBusinessVersion}
            </span>
          ) : null}
          {revision.fileVersionId ? (
            <details>
              <summary className="cursor-pointer">{copy.evidenceVersion}</summary>
              <code className="mt-1 block break-all" dir="ltr">
                {revision.fileVersionId}
              </code>
            </details>
          ) : null}
          {revision.evidenceUploaderActorId ? (
            <details>
              <summary className="cursor-pointer">{copy.uploader}</summary>
              <code className="mt-1 block break-all" dir="ltr">
                {revision.evidenceUploaderActorId}
              </code>
            </details>
          ) : null}
        </div>
      </details>
    </div>
  );
}

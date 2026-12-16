import Link from "next/link";

import { cn } from "cn";
import { Check, Circle, X } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import type { DrawingWorkspaceCopy } from "@/lib/i18n/drawing-workspace-copy";
import type {
  DesignComment,
  DesignDrawingApprovers,
  ProjectDesignDrawingRevision,
} from "@/server/auth/dashboard-data.mjs";

import { ShowOnDrawingButton } from "./show-on-drawing-button";

// Parts of the design drawing workspace (owner request 10 Dec 2026, modelled on the Stitch "S04 Structural
// Drawing Detail" screen). Server components: they only show what the API already returned.

type Fmt = (value: string) => string;

type StepState = { state: "done" | "waiting" | "rejected" | "todo"; text: string };

function StepIcon({ state }: { state: StepState["state"] }) {
  if (state === "done") return <Check aria-hidden className="size-4" />;
  if (state === "rejected") return <X aria-hidden className="size-4" />;
  return <Circle aria-hidden className="size-3.5" />;
}

/** "Mostafa Kandil (Lead Architect)" → "Mostafa Kandil": the step already says what the person does. */
function plainNames(names: string[], copy: DrawingWorkspaceCopy): string {
  if (names.length === 0) return copy.peopleNobody;
  return names.map((name) => name.replace(/\s*\([^)]*\)\s*$/, "")).join(", ");
}

/**
 * Two approval steps for one revision: technical sign-off, then the CEO's decision. Owner request 16 Dec 2026:
 * each step names who does it, and a line below names who sends the drawing to the owner and who receives it.
 */
export function ApprovalSteps({
  revision,
  copy,
  formatDate,
  approvers,
}: {
  revision: ProjectDesignDrawingRevision;
  copy: DrawingWorkspaceCopy;
  formatDate: Fmt;
  approvers?: DesignDrawingApprovers;
}) {
  const { technicalSignoff, ceoDecision } = revision.decisionHistory;
  const done = (date: string) => ({ state: "done" as const, text: copy.stepDone.replace("{date}", formatDate(date)) });
  const waiting = { state: "waiting" as const, text: copy.stepWaiting };
  const notYet = { state: "todo" as const, text: copy.stepNotYet };
  let technical: StepState = notYet;
  if (technicalSignoff) technical = done(technicalSignoff.recordedAt);
  else if (revision.status === "submitted") technical = waiting;
  let ceo: StepState = notYet;
  if (ceoDecision?.decision === "approved") ceo = done(ceoDecision.decidedAt);
  else if (ceoDecision)
    ceo = { state: "rejected", text: copy.stepRejected.replace("{date}", formatDate(ceoDecision.decidedAt)) };
  else if (revision.status === "pending-ceo-approval") ceo = waiting;
  const assigned = revision.assignedReviewers ?? [];
  const reviewers = assigned.length > 0 ? assigned : (approvers?.technical ?? []);
  const steps = [
    { label: copy.stepTechnical, ...technical, people: approvers ? plainNames(reviewers, copy) : null },
    { label: copy.stepCeo, ...ceo, people: approvers ? plainNames(approvers.ceo, copy) : null },
  ];
  return (
    <nav aria-label={copy.stepsLabel} className="min-w-0">
      <p className="text-muted-foreground mb-1.5 text-[0.7rem] font-medium tracking-wide uppercase">
        {copy.stepsLabel}
      </p>
      <ol className="flex flex-wrap items-center gap-2">
        {steps.map((step, index) => (
          <li key={step.label} className="flex items-center gap-2">
            {index > 0 ? <span aria-hidden className="bg-border h-px w-5 rtl:rotate-180" /> : null}
            <span
              className={cn(
                "inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm",
                step.state === "done" && "border-primary/30 bg-primary/10 text-foreground",
                step.state === "waiting" && "border-warning/40 bg-warning-bg text-warning",
                step.state === "rejected" && "border-destructive/40 bg-destructive/10",
                step.state === "todo" && "text-muted-foreground",
              )}
            >
              <StepIcon state={step.state} />
              <span className="font-medium">
                {index + 1}. {step.label}
              </span>
              <span className="text-muted-foreground text-xs">{step.text}</span>
              {step.people ? (
                <span className="text-foreground text-xs" dir="auto">
                  · {copy.peopleBy.replace("{names}", step.people)}
                </span>
              ) : null}
            </span>
          </li>
        ))}
      </ol>
      {approvers ? (
        <p className="text-muted-foreground mt-2 text-xs" dir="auto">
          {copy.peopleRoute
            .replace("{send}", plainNames(approvers.send, copy))
            .replace("{receive}", plainNames(approvers.receive, copy))}
        </p>
      ) : null}
    </nav>
  );
}

/** The newest step a revision reached, for the revision list. The CEO's decision is already its status, so only its date. */
function latestStep(revision: ProjectDesignDrawingRevision, copy: DrawingWorkspaceCopy, formatDate: Fmt): string {
  const { technicalSignoff, ceoDecision } = revision.decisionHistory;
  if (ceoDecision) return formatDate(ceoDecision.decidedAt);
  const step = (label: string, date: string) =>
    copy.latestStep.replace("{step}", label).replace("{date}", formatDate(date));
  if (technicalSignoff) return step(copy.stepTechnical, technicalSignoff.recordedAt);
  if (revision.submittedAt) return step(copy.submitted, revision.submittedAt);
  if (revision.evidenceUploadedAt) return step(copy.uploaded, revision.evidenceUploadedAt);
  return copy.noFile;
}

/** The revision list beside the drawing: newest first, the viewed one marked, each one a link that shows it. */
export function RevisionStack({
  revisions,
  selectedId,
  hrefFor,
  statusLabel,
  copy,
  formatDate,
  locale,
}: {
  revisions: ProjectDesignDrawingRevision[];
  selectedId: string;
  hrefFor: (revisionId: string) => string;
  statusLabel: (revision: ProjectDesignDrawingRevision) => string;
  copy: DrawingWorkspaceCopy;
  formatDate: Fmt;
  locale: DashboardLocale;
}) {
  const newestFirst = [...revisions].reverse();
  const currentId = newestFirst[0]?.revisionId;
  const count =
    revisions.length === 1
      ? copy.revisionsCountOne
      : copy.revisionsCount.replace(
          "{count}",
          new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB").format(revisions.length),
        );
  return (
    <Card>
      <CardHeader>
        <CardTitle>{copy.revisionsTitle}</CardTitle>
        <CardAction>
          <span className="text-muted-foreground text-sm">{count}</span>
        </CardAction>
      </CardHeader>
      <CardContent>
        <ul className="grid gap-2">
          {newestFirst.map((revision) => {
            const selected = revision.revisionId === selectedId;
            const { ceoDecision } = revision.decisionHistory;
            const latest = latestStep(revision, copy, formatDate);
            return (
              <li key={revision.revisionId}>
                <Link
                  href={hrefFor(revision.revisionId)}
                  scroll={false}
                  aria-current={selected ? "page" : undefined}
                  className={cn(
                    "hover:bg-muted/60 focus-visible:ring-ring flex items-center gap-3 rounded-xl border p-3 transition-colors focus-visible:ring-2 focus-visible:outline-none",
                    selected ? "border-primary/40 bg-primary/5" : "border-transparent",
                  )}
                >
                  <span
                    className={cn(
                      "grid size-10 shrink-0 place-items-center rounded-full text-sm font-semibold",
                      selected ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground",
                    )}
                    dir="ltr"
                  >
                    {revision.revisionCode}
                  </span>
                  <span className="grid min-w-0 flex-1 gap-0.5">
                    <span className="flex flex-wrap items-center gap-1.5 text-sm font-medium">
                      {revision.revisionId === currentId ? `${copy.current} · ` : ""}
                      {statusLabel(revision)}
                      {selected ? (
                        <span className="text-muted-foreground text-xs font-normal">· {copy.viewing}</span>
                      ) : null}
                    </span>
                    <span className="text-muted-foreground truncate text-xs">{latest}</span>
                  </span>
                  {ceoDecision?.decision === "approved" ? (
                    <Check aria-hidden className="text-primary size-4 shrink-0" />
                  ) : null}
                </Link>
              </li>
            );
          })}
        </ul>
      </CardContent>
    </Card>
  );
}

type CommentsState = { status: "ready"; comments: DesignComment[] } | { status: "hidden" } | { status: "unavailable" };

/** The review thread beside the drawing: this drawing's design comments, newest first, the viewed revision's first. */
export function ReviewThread({
  projectId,
  drawingId,
  selectedRevisionId,
  revisionCodes,
  comments,
  copy,
  relative,
  pinLabels = new Map(),
  children,
}: {
  projectId: string;
  drawingId: string;
  selectedRevisionId: string;
  /** Pinned comments on the selected revision: comment id to its label on the drawing (C1, C2, ...). */
  pinLabels?: Map<string, string>;
  revisionCodes: Map<string, string>;
  comments: CommentsState;
  copy: DrawingWorkspaceCopy;
  relative: Fmt;
  /** The "add a comment" form, when this person may raise one. */
  children?: React.ReactNode;
}) {
  const commentsHref = `/dashboard/projects/${encodeURIComponent(projectId)}/design/comments`;
  let body: React.ReactNode;
  if (comments.status === "hidden") {
    body = <p className="text-muted-foreground text-sm">{copy.reviewHidden}</p>;
  } else if (comments.status === "unavailable") {
    body = (
      <p className="text-muted-foreground text-sm" role="status">
        {copy.reviewUnavailable}
      </p>
    );
  } else {
    const forDrawing = comments.comments
      .filter((comment) => comment.drawingId === drawingId)
      .sort((a, b) => b.recordedAt.localeCompare(a.recordedAt));
    const onSelected = forDrawing.filter((comment) => comment.revisionId === selectedRevisionId);
    const others = forDrawing.length - onSelected.length;
    const shown = onSelected.length > 0 ? onSelected : forDrawing;
    body =
      shown.length === 0 ? (
        <p className="text-muted-foreground text-sm">{copy.reviewEmpty}</p>
      ) : (
        <>
          <ul className="grid gap-4">
            {shown.map((comment) => (
              <li
                key={comment.id}
                id={`design-comment-${comment.id}`}
                className={cn(
                  "border-s-2 ps-3",
                  comment.classification === "major" ? "border-destructive" : "border-muted-foreground/40",
                )}
              >
                <div className="mb-1 flex flex-wrap items-center gap-2 text-xs">
                  <Badge variant={comment.classification === "major" ? "destructive" : "secondary"}>
                    {comment.classification === "major" ? copy.major : copy.minor}
                  </Badge>
                  {pinLabels.has(comment.id) ? (
                    <Badge variant="outline" title={copy.pins.onDrawing} dir="ltr">
                      {pinLabels.get(comment.id)}
                    </Badge>
                  ) : null}
                  <Badge variant="outline">{copy.states[comment.state] ?? comment.state}</Badge>
                  <span className="text-muted-foreground">
                    · {copy.reviewOnRevision.replace("{code}", revisionCodes.get(comment.revisionId) ?? "—")} ·{" "}
                    {relative(comment.recordedAt)}
                  </span>
                </div>
                <p className="text-sm leading-relaxed whitespace-pre-wrap" dir="auto">
                  {comment.text}
                </p>
                {/* Owner request 16 Dec 2026: two clear buttons instead of a bare "Open" next to the "Open" state. */}
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <Button asChild size="sm" variant="outline" className="h-7 px-2.5 text-xs">
                    <Link href={`${commentsHref}/${encodeURIComponent(comment.id)}`}>{copy.reviewOpen}</Link>
                  </Button>
                  {pinLabels.has(comment.id) ? (
                    <ShowOnDrawingButton commentId={comment.id} label={copy.pins.showOnDrawing} />
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
          {onSelected.length > 0 && others > 0 ? (
            <p className="text-muted-foreground mt-3 text-xs">{copy.reviewMore.replace("{count}", String(others))}</p>
          ) : null}
        </>
      );
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle>{copy.reviewTitle}</CardTitle>
        <CardAction>
          <Link className="text-muted-foreground text-xs underline-offset-4 hover:underline" href={commentsHref}>
            {copy.reviewAll}
          </Link>
        </CardAction>
      </CardHeader>
      <CardContent className="grid gap-4">
        {body}
        {children ? <div className="border-t pt-4">{children}</div> : null}
      </CardContent>
    </Card>
  );
}

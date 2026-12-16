import { type DashboardLocale, interpolate } from "@/lib/i18n/dashboard-locale";
import { roleHomeCopy } from "@/lib/i18n/role-home-copy";
import { projectDesignComments, projectDesignReceiptInbox, projectDesignReviewQueue } from "@/server/auth/bff";

import type { HomeGroup } from "../role-home.mjs";
import { dueStatus } from "../role-home.mjs";
import { type HomeProject, perProjectGroup, whenText } from "./load-shared";

/** Design transmittals waiting for this reviewer (owner or consultant side). */
export function loadDesignReviewGroup(
  handle: string,
  locale: DashboardLocale,
  now: number,
  projects: readonly HomeProject[],
): Promise<HomeGroup> {
  const copy = roleHomeCopy[locale].groups;
  return perProjectGroup(
    projects,
    (project) => projectDesignReviewQueue(handle, project.id),
    (project, result) =>
      result.items.map((item) => ({
        id: `${project.id}:${item.transmittalId}`,
        title: interpolate(copy.reviews.item, { number: item.issueNumber }),
        context: interpolate(item.reviewDueAt ? copy.reviews.due : copy.reviews.context, {
          project: project.label,
          date: whenText(item.reviewDueAt ?? item.receivedAt, locale),
        }),
        // Owner request 17 Dec 2026: one drawing opens straight on its revision, where the sign-off is;
        // a package of several opens on that package in the review list.
        href:
          item.includedRevisions.length === 1
            ? `/dashboard/projects/${encodeURIComponent(project.id)}/design/drawings/${encodeURIComponent(item.includedRevisions[0].drawingId)}/revisions#revision-${encodeURIComponent(item.includedRevisions[0].revisionId)}`
            : `/dashboard/projects/${encodeURIComponent(project.id)}/design/review#transmittal-${encodeURIComponent(item.transmittalId)}`,
        status: item.overdue
          ? ("overdue" as const)
          : item.reviewDueAt
            ? dueStatus(item.reviewDueAt, now)
            : ("in-review" as const),
        due: item.reviewDueAt,
      })),
    { id: "reviews", title: copy.reviews.title },
  );
}

/** Sent transmittals this document controller still has to receive. */
export function loadDesignReceiptGroup(
  handle: string,
  locale: DashboardLocale,
  projects: readonly HomeProject[],
): Promise<HomeGroup> {
  const copy = roleHomeCopy[locale].groups;
  return perProjectGroup(
    projects,
    (project) => projectDesignReceiptInbox(handle, project.id),
    (project, result) =>
      result.items.map((item) => ({
        id: `${project.id}:${item.transmittalId}`,
        title: interpolate(copy.receipts.item, { number: item.issueNumber }),
        context: interpolate(copy.receipts.context, { project: project.label, date: whenText(item.sentAt, locale) }),
        // The receive form (record receipt, assign reviewers) is on the Review page; land on it.
        href: `/dashboard/projects/${encodeURIComponent(project.id)}/design/review#receive`,
        status: "pending" as const,
        due: null,
      })),
    { id: "receipts", title: copy.receipts.title },
  );
}

const STEP_ORDER = ["design.comment.close", "design.comment.resolve", "design.comment.respond"] as const;

/**
 * Drawing comments where the next step is this person's (owner request 17 Dec 2026): the reviewer closes a
 * resolved comment, the designer replies with a correction or marks it resolved. Each row opens the comment.
 */
export function loadDesignCommentGroup(
  handle: string,
  locale: DashboardLocale,
  projects: readonly HomeProject[],
): Promise<HomeGroup> {
  const copy = roleHomeCopy[locale].groups.comments;
  return perProjectGroup(
    projects,
    (project) => projectDesignComments(handle, project.id, null, 100),
    (project, result) =>
      result.comments.flatMap((comment) => {
        const step = STEP_ORDER.find((action) => comment.viewerActions.includes(action));
        if (!step) return [];
        const stepText = {
          "design.comment.close": copy.stepClose,
          "design.comment.resolve": copy.stepResolve,
          "design.comment.respond": copy.stepRespond,
        };
        const text = comment.text.length > 60 ? `${comment.text.slice(0, 57)}…` : comment.text;
        return [
          {
            id: `${project.id}:${comment.id}`,
            title: interpolate(copy.item, { number: comment.drawingNumber, text }),
            context: interpolate(copy.context, {
              project: project.label,
              step: stepText[step],
            }),
            href: `/dashboard/projects/${encodeURIComponent(project.id)}/design/comments/${encodeURIComponent(comment.id)}`,
            status: step === "design.comment.close" ? ("in-review" as const) : ("pending" as const),
            due: null,
          },
        ];
      }),
    { id: "design-comments", title: copy.title },
  );
}

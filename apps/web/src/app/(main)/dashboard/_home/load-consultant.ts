import { type DashboardLocale, interpolate } from "@/lib/i18n/dashboard-locale";
import { roleHomeCopy } from "@/lib/i18n/role-home-copy";
import { myTenderClarificationsToAnswer, projectDesignReceiptInbox, projectDesignReviewQueue } from "@/server/auth/bff";

import type { HomeGroup } from "../role-home.mjs";
import { dueStatus } from "../role-home.mjs";
import { type HomeProject, loadEvaluatorGroups, perProjectGroup, whenText } from "./load-shared";

/** Design transmittals to review and to receive, plus tender reviews assigned to this consultant. */
export async function loadConsultantGroups(
  handle: string,
  locale: DashboardLocale,
  now: number,
  projects: readonly HomeProject[],
): Promise<HomeGroup[]> {
  const copy = roleHomeCopy[locale].groups;
  const [reviews, receipts, questions, evaluator] = await Promise.all([
    perProjectGroup(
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
          href: `/dashboard/projects/${encodeURIComponent(project.id)}/design/review`,
          status: item.overdue
            ? ("overdue" as const)
            : item.reviewDueAt
              ? dueStatus(item.reviewDueAt, now)
              : ("in-review" as const),
          due: item.reviewDueAt,
        })),
      { id: "reviews", title: copy.reviews.title },
    ),
    perProjectGroup(
      projects,
      (project) => projectDesignReceiptInbox(handle, project.id),
      (project, result) =>
        result.items.map((item) => ({
          id: `${project.id}:${item.transmittalId}`,
          title: interpolate(copy.receipts.item, { number: item.issueNumber }),
          context: interpolate(copy.receipts.context, { project: project.label, date: whenText(item.sentAt, locale) }),
          // The receive form (record receipt, assign reviewers) is on the Review page.
          href: `/dashboard/projects/${encodeURIComponent(project.id)}/design/review`,
          status: "pending" as const,
          due: null,
        })),
      { id: "receipts", title: copy.receipts.title },
    ),
    loadBidderQuestionsGroup(handle, locale),
    loadEvaluatorGroups(handle, locale, now),
  ]);
  return [reviews, receipts, questions, ...evaluator];
}

/** Bidder questions waiting for the project director's answer; one row per tender, opening its question list. */
async function loadBidderQuestionsGroup(handle: string, locale: DashboardLocale): Promise<HomeGroup> {
  const copy = roleHomeCopy[locale].groups.bidderQuestions;
  const head = { id: "bidder-questions", title: copy.title };
  const result = await myTenderClarificationsToAnswer(handle);
  if (result.status !== "ready") return { ...head, items: [], unavailable: result.status !== "denied" };
  return {
    ...head,
    items: result.tenders
      .filter((tender) => tender.waiting > 0)
      .map((tender) => ({
        id: tender.tenderId,
        title: interpolate(copy.item, { tender: tender.packageNumber }),
        context: interpolate(copy.context, {
          count: String(tender.waiting),
          date: whenText(tender.oldestWaitingAt, locale),
        }),
        href: `/dashboard/tenders/${encodeURIComponent(tender.tenderId)}/documents?projectId=${encodeURIComponent(tender.projectId)}#clarifications`,
        status: "pending" as const,
        due: null,
      })),
  };
}

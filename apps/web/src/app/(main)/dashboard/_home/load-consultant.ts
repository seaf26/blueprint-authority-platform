import { type DashboardLocale, interpolate } from "@/lib/i18n/dashboard-locale";
import { roleHomeCopy } from "@/lib/i18n/role-home-copy";
import { projectDesignReceiptInbox, projectDesignReviewQueue } from "@/server/auth/bff";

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
  const [reviews, receipts, evaluator] = await Promise.all([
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
          href: `/dashboard/projects/${encodeURIComponent(project.id)}/design/transmittals`,
          status: "pending" as const,
          due: null,
        })),
      { id: "receipts", title: copy.receipts.title },
    ),
    loadEvaluatorGroups(handle, locale, now),
  ]);
  return [reviews, receipts, ...evaluator];
}

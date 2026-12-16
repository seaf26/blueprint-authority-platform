import { type DashboardLocale, interpolate } from "@/lib/i18n/dashboard-locale";
import { roleHomeCopy } from "@/lib/i18n/role-home-copy";
import { projectDesignCeoDecisionQueue } from "@/server/auth/bff";

import type { HomeGroup } from "../role-home.mjs";
import { loadDesignCommentGroup, loadDesignReceiptGroup, loadDesignReviewGroup } from "./load-design";
import { type HomeProject, loadEvaluatorGroups, loadOpeningsGroup, perProjectGroup } from "./load-shared";

/** CEO decisions, drawing comments, transmittals to receive or review, tender openings and evaluations waiting on the owner's people. Payments stay on their own screens for now. */
export async function loadOwnerGroups(
  handle: string,
  locale: DashboardLocale,
  now: number,
  projects: readonly HomeProject[],
): Promise<HomeGroup[]> {
  const copy = roleHomeCopy[locale].groups;
  const [ceo, comments, reviews, receipts, openings, evaluator] = await Promise.all([
    perProjectGroup(
      projects,
      (project) => projectDesignCeoDecisionQueue(handle, project.id),
      (project, result) =>
        result.items
          .filter((item) => item.canApprove || item.canReject)
          .map((item) => ({
            id: `${project.id}:${item.revisionId}`,
            title: interpolate(copy.ceo.item, { number: item.drawingNumber, title: item.drawingTitle }),
            context: interpolate(copy.ceo.context, { project: project.label, revision: item.revisionCode }),
            // Straight to the revision, where Approve and Reject are.
            href: `/dashboard/projects/${encodeURIComponent(project.id)}/design/drawings/${encodeURIComponent(item.drawingId)}/revisions#revision-${encodeURIComponent(item.revisionId)}`,
            status: "in-review" as const,
            due: null,
          })),
      { id: "ceo", title: copy.ceo.title },
    ),
    // Owner request 17 Dec 2026: the owner's reviewers and document controller saw no design work on Home.
    loadDesignCommentGroup(handle, locale, projects),
    loadDesignReviewGroup(handle, locale, now, projects),
    loadDesignReceiptGroup(handle, locale, projects),
    loadOpeningsGroup(handle, locale, now),
    loadEvaluatorGroups(handle, locale, now),
  ]);
  return [ceo, comments, reviews, receipts, openings, ...evaluator];
}

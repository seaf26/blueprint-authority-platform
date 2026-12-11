import { type DashboardLocale, interpolate } from "@/lib/i18n/dashboard-locale";
import { roleHomeCopy } from "@/lib/i18n/role-home-copy";
import { projectDesignCeoDecisionQueue } from "@/server/auth/bff";

import type { HomeGroup } from "../role-home.mjs";
import { type HomeProject, loadEvaluatorGroups, loadOpeningsGroup, perProjectGroup } from "./load-shared";

/** CEO decisions, tender openings and evaluations waiting on the owner's people. Payments stay on their own screens for now. */
export async function loadOwnerGroups(
  handle: string,
  locale: DashboardLocale,
  now: number,
  projects: readonly HomeProject[],
): Promise<HomeGroup[]> {
  const copy = roleHomeCopy[locale].groups;
  const [ceo, openings, evaluator] = await Promise.all([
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
    loadOpeningsGroup(handle, locale, now),
    loadEvaluatorGroups(handle, locale, now),
  ]);
  return [ceo, openings, ...evaluator];
}

import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

import type { ProjectReach } from "./project-reach.mjs";
import { type ProjectStageId, projectRouteFor } from "./project-route";
import { onlyMyStages } from "./team-stages";

/** One part of a project (a stage of its menu) offered as a one-click link on Home and on the project's Overview. */
export type ProjectPart = { readonly id: ProjectStageId; readonly title: string; readonly url: string };

/**
 * The same links, names and order as the project's stages in the side menu, so a tile never disagrees with the menu.
 * `contractCount` is null when the person cannot read the contract list.
 */
export function projectPartsFor(
  locale: DashboardLocale,
  input: {
    readonly projectId: string;
    readonly contractId?: string;
    readonly contractCount: number | null;
    readonly companyTypes: readonly string[];
    readonly reach?: ProjectReach;
    /** The person's own stages from their team jobs (spec 369); null or absent shows every stage. */
    readonly myStages?: readonly ProjectStageId[] | null;
  },
): ProjectPart[] {
  const hidden: readonly ProjectStageId[] = input.contractCount === 0 ? ["overview", "site"] : ["overview"];
  const stages = projectRouteFor(locale, {
    projectId: input.projectId,
    contractId: input.contractId,
    companyTypes: input.companyTypes,
    reach: input.reach,
  });
  // A part that needs a contract is offered once the project has one; with several, it leads to the contract list.
  return onlyMyStages(stages, input.myStages ?? null)
    .filter((stage) => !hidden.includes(stage.id))
    .filter((stage) => !stage.needsContract || (input.contractCount ?? 0) > 0)
    .map((stage) => ({ id: stage.id, title: stage.title, url: stage.url }));
}

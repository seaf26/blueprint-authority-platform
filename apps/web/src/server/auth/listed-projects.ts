import { parseMyContracts } from "@/app/(main)/dashboard/_home/my-contracts.mjs";
import { type ProjectReach, projectEntryHref, roleReachedFromGrants } from "@/navigation/sidebar/project-reach.mjs";
import { permittedProjects, tenderStatus } from "@/server/auth/bff";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";

import type { CurrentAccountAccessGrant, PermittedProject } from "./dashboard-data.mjs";

export type ListedProject = {
  id: string;
  label: string;
  recordVersion: number;
  reach: ProjectReach;
  /** Where choosing the project leads: the project page, or the contract / tender page for a role-only project. */
  href: string;
};

/**
 * The person's projects for "My projects" and the picker (owner decision 2026-12-09): the API list, plus, while the
 * practice server is an older build that lists only project-wide readers, the projects their current tender and
 * contract grants name. Pass `complete: false` for a partial page so nothing is added twice across pages.
 */
export async function listedProjects(
  handle: string,
  projects: readonly PermittedProject[],
  grants: readonly CurrentAccountAccessGrant[] | null,
  options: { complete: boolean; fallbackLabel: (projectId: string) => string },
): Promise<ListedProject[]> {
  const listed: ListedProject[] = projects.map((project) => {
    const reach = project.reach ?? { kind: "project" };
    return {
      id: project.id,
      label: project.label,
      recordVersion: project.recordVersion,
      reach,
      href: projectEntryHref(project.id, reach, grants ?? []),
    };
  });
  if (!options.complete || !grants) return listed;

  const reached = roleReachedFromGrants(grants, listed.map(({ id }) => id));
  // The older server cannot say whether a tender was awarded, so a bidder's tender-only project is kept only until
  // the bid deadline (stricter than the updated server, which keeps it until the award); losing bidders must not
  // keep it after the award. The owner's own tender staff keep it.
  const open = await Promise.all(
    reached.map(async ({ reach }) => reach.kind !== "tender" || (await tenderIsOpen(handle, reach.tenderId))),
  );
  const missing = reached.filter((_, index) => open[index]);
  if (missing.length === 0) return listed;
  const labels = await contractProjectLabels(handle);
  return [
    ...listed,
    ...missing.map(({ projectId, reach }) => ({
      id: projectId,
      label: labels.get(projectId) ?? options.fallbackLabel(projectId),
      recordVersion: 1,
      reach,
      href: projectEntryHref(projectId, reach, grants),
    })),
  ];
}

/** Project names from the contractor's own contract list; other people get the plain fallback name. */
async function contractProjectLabels(handle: string): Promise<Map<string, string>> {
  const result = await onboardingSessionRequest(handle, "GET", "/api/v1/contracts");
  const rows = result.status === "ok" ? parseMyContracts(result.data) : [];
  return new Map(rows.map((row) => [row.projectId, row.projectLabel]));
}

async function tenderIsOpen(handle: string, tenderId: string): Promise<boolean> {
  const result = await tenderStatus(handle, tenderId);
  if (result.status !== "ready") return false;
  const workspace = result.workspace;
  if (workspace.audience === "owner") return true;
  return workspace.stage === "published" && Date.parse(workspace.bidDeadline) > Date.now();
}

const DESIGN_VIEW_DISCIPLINES = ["architectural", "structural", "mep", "low-current", "civil"] as const;

/**
 * Projects an outside design company reaches only through the Design view of a discipline (the plain list leaves
 * them out). Each opens in the view it was found in. `complete` is false when any discipline could not be read whole.
 */
export async function designViewProjects(
  handle: string,
  alreadyListed: readonly string[],
): Promise<{ projects: ListedProject[]; complete: boolean }> {
  const perDiscipline = await Promise.all(
    DESIGN_VIEW_DISCIPLINES.map((designDiscipline) =>
      permittedProjects(handle, null, { phase: "Design", designDiscipline }),
    ),
  );
  const seen = new Set(alreadyListed);
  const projects: ListedProject[] = [];
  let complete = true;
  perDiscipline.forEach((result, index) => {
    if (result.status !== "ready" || result.nextCursor !== null) complete = false;
    if (result.status !== "ready") return;
    for (const project of result.projects) {
      if (seen.has(project.id)) continue;
      seen.add(project.id);
      projects.push({
        id: project.id,
        label: project.label,
        recordVersion: project.recordVersion,
        reach: { kind: "project" },
        href: `/dashboard/projects/${encodeURIComponent(project.id)}?phase=Design&design_discipline=${DESIGN_VIEW_DISCIPLINES[index]}`,
      });
    }
  });
  return { projects, complete };
}

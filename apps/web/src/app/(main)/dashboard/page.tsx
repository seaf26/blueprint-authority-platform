import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { roleHomeCopy } from "@/lib/i18n/role-home-copy";
import {
  currentCustomer,
  permittedProjects,
  projectContracts,
  projectDesignTenderReadiness,
  SESSION_COOKIE,
} from "@/server/auth/bff";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";

import { loadMyActions } from "./_home/load-actions";
import { loadConsultantGroups } from "./_home/load-consultant";
import { loadContractorGroups } from "./_home/load-contractor";
import { loadOwnerGroups } from "./_home/load-owner";
import { parseMyContracts } from "./_home/my-contracts.mjs";
import { type ProjectStageKey, RoleHome } from "./_home/role-home";
import { parseProjectProfile } from "./projects/[projectId]/project-profile.mjs";
import { projectStage } from "./projects/portfolio-overview.mjs";
import { homeKindFor } from "./role-home.mjs";

const PROJECT_STAGE_CAP = 6;
const STAGE_RANK: readonly ProjectStageKey[] = [
  "design",
  "tenderReady",
  "contractDraft",
  "contractActive",
  "siteActive",
];
const DESIGN_DISCIPLINES = ["architectural", "structural", "mep", "low-current", "civil"] as const;

export async function generateMetadata(): Promise<Metadata> {
  const locale = resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
  return { title: roleHomeCopy[locale].title };
}

/** Home for owners, consultants and contractors; every other account keeps the portfolio overview. */
export default async function Page() {
  const cookieStore = await cookies();
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");

  const account = await currentCustomer(handle);
  if (account.status === "unauthenticated") redirect("/auth/v2/login");
  if (account.status !== "ready") redirect("/dashboard/projects");
  const kind = homeKindFor(account.customer.companyTypes);
  if (kind === "portfolio") redirect("/dashboard/projects");

  const projects = await permittedProjects(handle);
  if (projects.status === "unauthenticated") redirect("/auth/v2/login");
  const list: { id: string; label: string; query?: string; href?: string }[] =
    projects.status === "ready" ? projects.projects.map(({ id, label }) => ({ id, label })) : [];
  let listComplete = projects.status === "ready" && projects.nextCursor === null;
  if (kind === "consultant") {
    // An outside design company is only offered a project through the Design view of one discipline, so ask once per
    // discipline and merge. Each project keeps the view it was found in, because its page needs that view to open.
    const perDiscipline = await Promise.all(
      DESIGN_DISCIPLINES.map((designDiscipline) =>
        permittedProjects(handle, null, { phase: "Design", designDiscipline }),
      ),
    );
    const seen = new Set(list.map((project) => project.id));
    perDiscipline.forEach((result, index) => {
      if (result.status !== "ready") {
        listComplete = false;
        return;
      }
      if (result.nextCursor !== null) listComplete = false;
      for (const project of result.projects) {
        if (seen.has(project.id)) continue;
        seen.add(project.id);
        list.push({
          id: project.id,
          label: project.label,
          query: `?phase=Design&design_discipline=${DESIGN_DISCIPLINES[index]}`,
        });
      }
    });
  }
  // A contractor is never offered a project directly: its access comes through contracts. Take the projects from the
  // contracts it may read, and read the stage straight from the contract, because the project pages are closed to it.
  const contractorStage = new Map<string, ProjectStageKey>();
  if (kind === "contractor") {
    const mine = await onboardingSessionRequest(handle, "GET", "/api/v1/contracts");
    if (mine.status === "unauthenticated") redirect("/auth/v2/login");
    listComplete = mine.status === "ok";
    const rows = mine.status === "ok" ? parseMyContracts(mine.data) : [];
    for (const row of rows) {
      const stage: ProjectStageKey =
        row.state === "Draft" ? "contractDraft" : row.siteActivation === "Available" ? "siteActive" : "contractActive";
      const known = contractorStage.get(row.projectId);
      // Several contracts on one project: show the furthest stage.
      if (known === undefined || STAGE_RANK.indexOf(stage) > STAGE_RANK.indexOf(known))
        contractorStage.set(row.projectId, stage);
      if (!list.some((project) => project.id === row.projectId)) {
        list.push({
          id: row.projectId,
          label: row.projectLabel,
          href: `/dashboard/site?projectId=${encodeURIComponent(row.projectId)}`,
        });
      }
    }
  }
  // Stage of the first few projects, read with the viewer's own permissions. Unreadable stays unknown, never "Design".
  const detail = await Promise.all(
    list.slice(0, PROJECT_STAGE_CAP).map(async (project) => {
      if (kind === "contractor") return { stage: contractorStage.get(project.id) ?? null, profile: null };
      const [readiness, contracts, profileResult] = await Promise.all([
        projectDesignTenderReadiness(handle, project.id),
        projectContracts(handle, project.id),
        // The API leaves the budget out for anyone outside the owner company, so what comes back is safe to show.
        onboardingSessionRequest(handle, "GET", `/api/v1/projects/${encodeURIComponent(project.id)}/profile`),
      ]);
      const profile = profileResult.status === "ok" ? parseProjectProfile(profileResult.data, project.id) : null;
      // A person who cannot see contracts looks the same as a project with none, so past "design" the stage is unknown for them.
      const contractsSeen = contracts.status === "ready" && contracts.contracts.length > 0;
      const stageKnown =
        (readiness.status === "ready" || contracts.status === "ready") &&
        (kind === "owner" || contractsSeen || !(readiness.status === "ready" && readiness.ready));
      const stage = !stageKnown
        ? null
        : projectStage(
            readiness.status === "ready" ? readiness : null,
            contracts.status === "ready" ? contracts.contracts : null,
          );
      return { stage, profile };
    }),
  );
  const projectRows = list.map((project, index) => ({
    ...project,
    stage: detail[index]?.stage ?? null,
    profile: detail[index]?.profile ?? null,
  }));
  const now = Date.now();
  const [groups, actions] = await Promise.all([
    kind === "contractor"
      ? loadContractorGroups(handle, locale, now)
      : kind === "consultant"
        ? loadConsultantGroups(handle, locale, now, list)
        : loadOwnerGroups(handle, locale, now, list),
    // Owner pick 9 Dec 2026: Home shows the person's own last actions, read with actor=me.
    loadMyActions(handle, list),
  ]);

  return (
    <RoleHome
      accountId={account.customer.id}
      actions={actions}
      companyLabel={account.customer.label}
      groups={groups}
      kind={kind}
      locale={locale}
      projects={projectRows}
      now={now}
      projectsComplete={listComplete}
    />
  );
}

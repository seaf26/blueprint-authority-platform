import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { roleHomeCopy } from "@/lib/i18n/role-home-copy";
import { type ProjectPart, projectPartsFor } from "@/navigation/sidebar/project-parts";
import { soleContractOf } from "@/navigation/sidebar/remembered-work-context.mjs";
import {
  currentCustomer,
  permittedProjects,
  projectContracts,
  projectDesignTenderReadiness,
  SESSION_COOKIE,
} from "@/server/auth/bff";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";
import { myTeamStages } from "@/server/team/my-team-stages";

import type { ProjectStageKey } from "./_components/project-parts";
import { loadHomeAttendance } from "./_home/home-attendance";
import { loadHomeLeave } from "./_home/home-leave";
import { loadHomeLoans } from "./_home/home-loans";
import { loadHomeOvertime } from "./_home/home-overtime";
import { loadHomeWorkers } from "./_home/home-workers";
import { loadMyActions } from "./_home/load-actions";
import { loadConsultantGroups } from "./_home/load-consultant";
import { type HomeContract, loadContractTaskGroups } from "./_home/load-contract-tasks";
import { loadContractorGroups } from "./_home/load-contractor";
import { loadOwnerGroups } from "./_home/load-owner";
import { loadPaymentGroups } from "./_home/load-payments";
import { loadProjectStatus, type ProjectStatus } from "./_home/load-project-status";
import { type HomeSiteContract, loadSiteGroups } from "./_home/load-site";
import { loadStockHome } from "./_home/load-stock";
import { parseMyContracts } from "./_home/my-contracts.mjs";
import { RoleHome } from "./_home/role-home";
import { parseProjectProfile } from "./projects/[projectId]/project-profile.mjs";
import { knownProjectStage } from "./projects/portfolio-overview.mjs";
import { homeKindFor } from "./role-home.mjs";

const PROJECT_STAGE_CAP = 6;
/** The owner sees every project's status on Home without choosing one (owner report 2026-12-10), up to this many. */
const OWNER_STATUS_CAP = 24;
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
  const myStages = await myTeamStages(handle);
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
  const contractorContracts = new Map<string, string[]>();
  // Contracts whose Site is open, read for the "Your tasks today" list (owner request 11 Dec 2026).
  const siteContracts: HomeSiteContract[] = [];
  // Every contract the person reaches, for contract tasks on Home (UX plan step 2).
  const homeContracts: HomeContract[] = [];
  if (kind === "contractor") {
    const mine = await onboardingSessionRequest(handle, "GET", "/api/v1/contracts");
    if (mine.status === "unauthenticated") redirect("/auth/v2/login");
    listComplete = mine.status === "ok";
    const rows = mine.status === "ok" ? parseMyContracts(mine.data) : [];
    for (const row of rows) {
      homeContracts.push({
        projectId: row.projectId,
        projectLabel: row.projectLabel,
        contractId: row.contractId,
        state: row.state,
      });
      contractorContracts.set(row.projectId, [...(contractorContracts.get(row.projectId) ?? []), row.contractId]);
      if (row.state === "Active" && row.siteActivation === "Available")
        siteContracts.push({ projectId: row.projectId, projectLabel: row.projectLabel, contractId: row.contractId });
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
  const now = Date.now();
  const detail = await Promise.all(
    list.slice(0, kind === "owner" ? OWNER_STATUS_CAP : PROJECT_STAGE_CAP).map(async (project) => {
      if (kind === "contractor")
        return {
          stage: contractorStage.get(project.id) ?? null,
          profile: null,
          status: null as ProjectStatus | null,
          contracts: null as readonly { id: string; state: string }[] | null,
        };
      const [readiness, contracts, profileResult] = await Promise.all([
        projectDesignTenderReadiness(handle, project.id),
        projectContracts(handle, project.id),
        // The API leaves the budget out for anyone outside the owner company, so what comes back is safe to show.
        onboardingSessionRequest(handle, "GET", `/api/v1/projects/${encodeURIComponent(project.id)}/profile`),
      ]);
      const profile = profileResult.status === "ok" ? parseProjectProfile(profileResult.data, project.id) : null;
      const stage = knownProjectStage(readiness, contracts, kind === "owner");
      const status =
        kind === "owner"
          ? await loadProjectStatus(handle, project.id, contracts.status === "ready" ? contracts.contracts : null, now)
          : null;
      return { stage, profile, status, contracts: contracts.status === "ready" ? contracts.contracts : null };
    }),
  );
  // Owner report 2026-12-10 ("the main features do not appear right away"): each project on Home lists its parts
  // (Design, Tender, Contract, Site, Payments, Records) as one-click links, the same as the project's side menu.
  const partsOf = (
    project: (typeof list)[number],
    contracts: readonly { id: string; state: string }[] | null | undefined,
  ): ProjectPart[] => {
    // An outside design company opens a project only through one discipline's Design view; nothing else is offered.
    if (project.query) return [];
    const input = { projectId: project.id, companyTypes: account.customer.companyTypes, myStages };
    if (kind !== "contractor")
      return projectPartsFor(locale, {
        ...input,
        contractId: soleContractOf(contracts),
        contractCount: contracts?.length ?? null,
      });
    // A contractor reaches the project through a contract; with several, they pick one after opening the project.
    const own = contractorContracts.get(project.id);
    if (own?.length !== 1 || !own[0]) return [];
    return projectPartsFor(locale, {
      ...input,
      contractId: own[0],
      contractCount: null,
      reach: { kind: "contract", contractId: own[0] },
    });
  };
  const projectRows = list.map((project, index) => ({
    ...project,
    stage: detail[index]?.stage ?? null,
    profile: detail[index]?.profile ?? null,
    status: detail[index]?.status ?? null,
    parts: partsOf(project, detail[index]?.contracts),
  }));
  if (kind === "consultant")
    list.forEach((project, index) => {
      for (const contract of detail[index]?.contracts ?? [])
        if (contract.state === "Active")
          siteContracts.push({ projectId: project.id, projectLabel: project.label, contractId: contract.id });
    });
  // UX plan step 2 (owner request 11 Dec 2026): payment claims waiting on the owner's or consultant's people.
  const paymentContracts: HomeSiteContract[] =
    kind === "contractor"
      ? []
      : list.flatMap((project, index) =>
          (detail[index]?.contracts ?? [])
            .filter((contract) => contract.state === "Active")
            .map((contract) => ({ projectId: project.id, projectLabel: project.label, contractId: contract.id })),
        );
  let reachedRows: ReturnType<typeof parseMyContracts> = [];
  if (kind !== "contractor") {
    list.forEach((project, index) => {
      for (const contract of detail[index]?.contracts ?? [])
        homeContracts.push({
          projectId: project.id,
          projectLabel: project.label,
          contractId: contract.id,
          state: contract.state,
        });
    });
    // Owner and consultant staff who hold only a contract role (finance, treasury, resident engineer) reach their
    // contracts through the contract list, not the project list.
    const reached = await onboardingSessionRequest(handle, "GET", "/api/v1/contracts");
    reachedRows = reached.status === "ok" ? parseMyContracts(reached.data) : [];
    for (const row of reachedRows)
      if (!homeContracts.some((contract) => contract.contractId === row.contractId))
        homeContracts.push({
          projectId: row.projectId,
          projectLabel: row.projectLabel,
          contractId: row.contractId,
          state: row.state,
        });
    // A resident engineer reached only through the contract still has Site work on it (owner decision 11 Dec 2026).
    if (kind === "consultant")
      for (const row of homeContracts)
        if (row.state === "Active" && !siteContracts.some((contract) => contract.contractId === row.contractId))
          siteContracts.push({ projectId: row.projectId, projectLabel: row.projectLabel, contractId: row.contractId });
  }
  const [siteGroups, paymentGroups, contractGroups, roleGroups, actions, stock, attendance, workers, leave, overtime, loans] =
    await Promise.all([
      // Site work goes first, so an inspection request waiting on a site engineer leads the list.
      kind === "consultant" || kind === "contractor"
        ? loadSiteGroups(handle, locale, now, kind, account.customer.id, siteContracts)
        : Promise.resolve([]),
      loadPaymentGroups(handle, locale, paymentContracts),
      loadContractTaskGroups(handle, locale, homeContracts, kind === "contractor"),
      kind === "contractor"
        ? loadContractorGroups(handle, locale, now)
        : kind === "consultant"
          ? loadConsultantGroups(handle, locale, now, list)
          : loadOwnerGroups(handle, locale, now, list),
      // Owner pick 9 Dec 2026: Home shows the person's own last actions, read with actor=me.
      loadMyActions(handle, list),
      // Spec 366: only a contractor has its own stores.
      kind === "contractor" ? loadStockHome(handle, locale) : Promise.resolve({ groups: [], kept: [] }),
      // Spec 371: the person's own day, and days left open at the places they close.
      loadHomeAttendance(handle),
      // Spec 373: only a contractor has daily-paid workers.
      kind === "contractor" ? loadHomeWorkers(handle) : Promise.resolve(null),
      // Spec 377: leave requests waiting for this person.
      loadHomeLeave(handle),
      // Spec 378: overtime waiting for this person.
      loadHomeOvertime(handle),
      // Spec 379: loans waiting for this person.
      loadHomeLoans(handle),
    ]);
  const groups = [...siteGroups, ...stock.groups, ...paymentGroups, ...contractGroups, ...roleGroups];
  // UX gap found 11 Dec 2026: owner and consultant staff who hold only a contract role (treasury, finance, resident
  // engineer) saw "No projects yet". Their projects now show through the contracts they may read, opening on the
  // contract, the same way a contractor's do.
  const reachedProjects: typeof projectRows = [];
  for (const row of reachedRows) {
    if (list.some((project) => project.id === row.projectId)) continue;
    const own = reachedRows.filter((other) => other.projectId === row.projectId);
    if (reachedProjects.some((project) => project.id === row.projectId)) continue;
    const contractHref = `/dashboard/projects/${encodeURIComponent(row.projectId)}/contracts/${encodeURIComponent(row.contractId)}`;
    const stages = own.map((other): ProjectStageKey => {
      if (other.state === "Draft") return "contractDraft";
      return other.siteActivation === "Available" ? "siteActive" : "contractActive";
    });
    reachedProjects.push({
      id: row.projectId,
      label: row.projectLabel,
      href: own.length === 1 ? contractHref : `/dashboard/projects/${encodeURIComponent(row.projectId)}`,
      stage: stages.reduce((best, stage) => (STAGE_RANK.indexOf(stage) > STAGE_RANK.indexOf(best) ? stage : best)),
      profile: null,
      status: null,
      parts:
        own.length === 1
          ? projectPartsFor(locale, {
              projectId: row.projectId,
              companyTypes: account.customer.companyTypes,
              myStages,
              contractId: row.contractId,
              contractCount: null,
              reach: { kind: "contract", contractId: row.contractId },
            })
          : [],
    });
  }

  return (
    <RoleHome
      accountId={account.customer.id}
      actions={actions}
      attendance={attendance}
      workers={workers}
      leave={leave}
      overtime={overtime}
      loans={loans}
      companyLabel={account.customer.label}
      groups={groups}
      kind={kind}
      locale={locale}
      projects={[...projectRows, ...reachedProjects]}
      now={now}
      projectsComplete={listComplete}
      stores={stock.kept}
    />
  );
}

import { type DashboardLocale, dashboardMessages } from "@/lib/i18n/dashboard-locale";

import type { ProjectReach } from "./project-reach.mjs";

/**
 * Owner pick 9 Dec 2026 ("Place bar + project sidebar"): inside a project the sidebar is that project's stages, in
 * lifecycle order. Nothing is shown locked: a stage that needs a contract links to the project's contract list instead,
 * and a page the person cannot open is left out.
 */
export type ProjectStageId = "overview" | "design" | "tender" | "contract" | "site" | "payments" | "records";

export interface ProjectRoutePage {
  id: string;
  title: string;
  url: string;
  /** Extra paths that count as this page (sub-records, print views). */
  match?: RegExp;
}

export interface ProjectRouteStage {
  id: ProjectStageId;
  title: string;
  /** Where the stage name itself leads. */
  url: string;
  pages: ProjectRoutePage[];
  /** Shown instead of the pages when the stage needs a contract and none is chosen yet. */
  needsContract?: boolean;
}

export interface ProjectRouteInput {
  projectId: string;
  contractId?: string;
  companyTypes: readonly string[];
  /** How the person reaches this project; a tender or contract role sees only that part. */
  reach?: ProjectReach;
  /** True once the chosen contract's chat is known to be closed to this person. */
  hideTeamChat?: boolean;
  /** True once the server says this person is site staff on the chosen contract (owner decision 11 Dec 2026). */
  showStaffTasks?: boolean;
  /** True once the server says this person has a purchasing job on the chosen contract (spec 364). */
  showMaterialRequests?: boolean;
  /** True once the server says this person is a Director or Buyer on the chosen contract (spec 364, part 4). */
  showPriceRequests?: boolean;
  /** True once the server says this person may open the deliveries of the chosen contract (spec 383). */
  showDeliveries?: boolean;
  /** True once the server says this person is the contract's Resident Engineer, who reads shared machine papers (spec 367). */
  showMachinePapers?: boolean;
  /** True once the server says this person is from the contractor on this contract, who can report a stopped machine (spec 376). */
  showSiteMachines?: boolean;
  /** True once the server says this person may build the project's BOQ sheets (spec 358, owner request 18 Dec 2026). */
  showBoqSheets?: boolean;
  /** Contract page ids the server has refused to this person; those links are left out (owner decision 9 and 16 Dec 2026). */
  refusedContractPages?: readonly string[];
}

/** Each contract page and the list route the menu asks to learn whether this person may open it. */
export const CONTRACT_PAGE_ACCESS_ROUTES = {
  "contract-overview": "site-handover",
  "contract-draft": "draft",
  "contract-handover": "site-handover",
  "contract-team": "site-handover",
  "contract-appointments": "execution-appointments",
  "contract-programme": "programme",
  "contract-completion": "completion",
} as const;

const BUSINESS = ["Owner", "Client", "Consultant", "Contractor"];

function siteUrl(path: string, projectId: string, contractId?: string) {
  const query = new URLSearchParams();
  if (contractId) query.set("contractId", contractId);
  query.set("projectId", projectId);
  return `/dashboard/site${path}?${query.toString()}`;
}

export function projectRouteFor(locale: DashboardLocale, input: ProjectRouteInput): ProjectRouteStage[] {
  const copy = dashboardMessages[locale].nav;
  const {
    projectId,
    contractId,
    companyTypes,
    showStaffTasks,
    showMachinePapers,
    showSiteMachines,
    showBoqSheets,
    showMaterialRequests,
    showPriceRequests,
    showDeliveries,
  } = input;
  const refused = new Set(input.refusedContractPages ?? []);
  const reach = input.reach ?? { kind: "project" };
  const isBusiness = companyTypes.some((type) => BUSINESS.includes(type));
  const project = `/dashboard/projects/${encodeURIComponent(projectId)}`;
  const contract = contractId ? `${project}/contracts/${encodeURIComponent(contractId)}` : null;
  const chooseContract = `${project}#contracts`;

  const overview: ProjectRouteStage = { id: "overview", title: copy.stageOverview, url: project, pages: [] };
  const design: ProjectRouteStage = {
    id: "design",
    title: copy.stageDesign,
    url: `${project}/design`,
    // The Design pages are tabs on the Design pages themselves; which ones show depends on what the API allows.
    pages: [],
  };
  // The owner company has a Tender page; others keep the Tender card on the Overview.
  const ownsTenders = companyTypes.some((type) => type === "Owner" || type === "Client");
  const tender: ProjectRouteStage =
    reach.kind === "tender"
      ? {
          id: "tender",
          title: copy.stageTender,
          url: `/dashboard/tenders/${encodeURIComponent(reach.tenderId)}/status?projectId=${encodeURIComponent(projectId)}`,
          pages: [],
        }
      : {
          id: "tender",
          title: copy.stageTender,
          url: ownsTenders ? `${project}/tenders` : `${project}#tender`,
          // Owner request 18 Dec 2026: BOQ sheets has its own line under Tender, for those who may build them.
          pages:
            ownsTenders && showBoqSheets
              ? [
                  {
                    id: "tender-list",
                    title: copy.tenderList,
                    url: `${project}/tenders`,
                    match: /^\/dashboard\/projects\/[^/]+\/tenders\/new(\/|$)/,
                  },
                  { id: "tender-boq-sheets", title: copy.boqSheets, url: `${project}/tenders/boq-sheets` },
                ]
              : [],
        };

  const contractStage: ProjectRouteStage = contract
    ? {
        id: "contract",
        title: copy.stageContract,
        url: contract,
        pages: [
          { id: "contract-overview", title: copy.contractOverview, url: contract },
          { id: "contract-draft", title: copy.contractDraft, url: `${contract}/draft` },
          { id: "contract-handover", title: copy.contractHandover, url: `${contract}/handover` },
          { id: "contract-team", title: copy.contractTeam, url: `${contract}/team` },
          { id: "contract-appointments", title: copy.contractAppointments, url: `${contract}/appointments` },
          { id: "contract-programme", title: copy.contractProgramme, url: `${contract}/programme` },
          { id: "contract-completion", title: copy.contractCompletion, url: `${contract}/completion` },
        ].filter((page) => !refused.has(page.id)),
      }
    : { id: "contract", title: copy.stageContract, url: chooseContract, pages: [], needsContract: true };

  const materialRequests: ProjectRoutePage | null =
    showMaterialRequests && contractId
      ? {
          id: "site-material-requests",
          title: copy.siteMaterialRequests,
          url: siteUrl("/material-requests", projectId, contractId),
        }
      : null;
  const purchasingPages: ProjectRoutePage[] = [
    ...(materialRequests ? [materialRequests] : []),
    ...(showPriceRequests && contractId
      ? [
          {
            id: "site-price-requests",
            title: copy.sitePriceRequests,
            url: siteUrl("/price-requests", projectId, contractId),
            match: /^\/dashboard\/site\/price-requests(\/|$)/,
          },
          // The same people: whoever chooses an offer orders it (spec 382).
          {
            id: "site-purchase-orders",
            title: copy.sitePurchaseOrders,
            url: siteUrl("/purchase-orders", projectId, contractId),
            match: /^\/dashboard\/site\/purchase-orders(\/|$)/,
          },
        ]
      : []),
    ...(showDeliveries && contractId
      ? [{ id: "site-deliveries", title: copy.siteDeliveries, url: siteUrl("/deliveries", projectId, contractId) }]
      : []),
  ];

  const site: ProjectRouteStage = {
    id: "site",
    title: copy.stageSite,
    url: siteUrl("", projectId, contractId),
    pages: isBusiness
      ? [
          {
            id: "site-command-center",
            title: copy.workflowInspections,
            url: siteUrl("", projectId, contractId),
            match: /^\/dashboard\/site\/(inspections|inspection-coordination|daily-reports)(\/|$)/,
          },
          { id: "site-report", title: copy.siteReport, url: siteUrl("/report", projectId, contractId) },
          { id: "site-forms", title: copy.siteForms, url: siteUrl("/forms", projectId, contractId) },
          { id: "site-records", title: copy.siteRecords, url: siteUrl("/records", projectId, contractId) },
          { id: "site-itp", title: copy.siteItp, url: siteUrl("/itp", projectId, contractId) },
          {
            id: "site-quality-report",
            title: copy.siteQualityReport,
            url: siteUrl("/quality-report", projectId, contractId),
          },
          { id: "site-concrete", title: copy.siteConcrete, url: siteUrl("/concrete", projectId, contractId) },
          { id: "site-risks", title: copy.siteRisks, url: siteUrl("/risks", projectId, contractId) },
          ...(showStaffTasks && contractId
            ? [{ id: "site-staff-tasks", title: copy.siteStaffTasks, url: siteUrl("/tasks", projectId, contractId) }]
            : []),
          ...(showSiteMachines && contractId
            ? [{ id: "site-machines", title: copy.siteMachines, url: siteUrl("/machines", projectId, contractId) }]
            : []),
          ...purchasingPages,
          ...(showMachinePapers && contractId
            ? [
                {
                  id: "site-machine-papers",
                  title: copy.siteMachinePapers,
                  url: siteUrl("/machine-papers", projectId, contractId),
                },
              ]
            : []),
          { id: "site-changes", title: copy.siteChanges, url: siteUrl("/changes", projectId, contractId) },
        ]
      : [],
  };

  const payments: ProjectRouteStage = contract
    ? { id: "payments", title: copy.stagePayments, url: `${contract}/payments`, pages: [] }
    : { id: "payments", title: copy.stagePayments, url: chooseContract, pages: [], needsContract: true };

  const records: ProjectRouteStage = {
    id: "records",
    title: copy.stageRecords,
    url: isBusiness ? `${project}/activity` : `${project}/search`,
    pages: [
      ...(isBusiness ? [{ id: "activity-log", title: copy.activityLog, url: `${project}/activity` }] : []),
      { id: "project-documents", title: copy.projectDocuments, url: `${project}/documents` },
      { id: "project-search", title: copy.projectSearchLink, url: `${project}/search` },
    ],
  };

  // A tender role sees only its tender; a contract role sees only its contract, its site and its payments.
  if (reach.kind === "tender") return [tender];
  if (reach.kind === "contract") {
    // A Buyer holds no other job on the contract: every contract page is refused, so only their own pages are listed.
    if (materialRequests && contractStage.pages.length === 0)
      return [{ ...site, url: materialRequests.url, pages: purchasingPages }];
    return [contractStage, ...(isBusiness ? [site] : []), payments].filter((stage) => !stage.needsContract);
  }
  return [overview, design, tender, contractStage, ...(isBusiness ? [site] : []), payments, records];
}

function pathOf(url: string) {
  return url.split(/[?#]/, 1)[0] ?? url;
}

/** True when the page address is this page (or one of its sub-records). */
export function isRoutePageActive(page: ProjectRoutePage, pathname: string): boolean {
  const target = pathOf(page.url);
  if (pathname === target) return true;
  return Boolean(page.match?.test(pathname));
}

/**
 * Team chat has its own line in the project menu, apart from the stages (owner request 16 Dec 2026), so nobody has to
 * unfold Records to find it. Shown once a contract is open, to business companies, unless its chat is closed to them.
 */
export function teamChatPageFor(locale: DashboardLocale, input: ProjectRouteInput): ProjectRoutePage | null {
  const { projectId, contractId, companyTypes, hideTeamChat } = input;
  if (!contractId || hideTeamChat || !companyTypes.some((type) => BUSINESS.includes(type))) return null;
  const url = `/dashboard/projects/${encodeURIComponent(projectId)}/contracts/${encodeURIComponent(contractId)}/chat`;
  return { id: "team-chat", title: dashboardMessages[locale].nav.teamChat, url };
}

/** The stage and page the address belongs to, used to mark the stage line and name the page in the place bar. */
export function activeRouteOf(
  stages: readonly ProjectRouteStage[],
  pathname: string,
): { stage?: ProjectRouteStage; page?: ProjectRoutePage } {
  for (const stage of stages) {
    const page = stage.pages.find((candidate) => isRoutePageActive(candidate, pathname));
    if (page) return { stage, page };
  }
  // Longest stage address that the page sits under (a contract page under the contract, a design record under Design).
  // The AI assistant page belongs to no stage (owner request 16 Dec 2026); it has its own menu line.
  if (/^\/dashboard\/projects\/[^/]+\/assistant(\/|$)/.test(pathname)) return {};
  // So does Team chat (owner request 16 Dec 2026).
  if (/\/contracts\/[^/]+\/chat(\/|$)/.test(pathname)) return {};
  let best: ProjectRouteStage | undefined;
  for (const stage of stages) {
    const base = pathOf(stage.url);
    if (stage.needsContract || base === "/dashboard/site") continue;
    if ((pathname === base || pathname.startsWith(`${base}/`)) && (!best || base.length > pathOf(best.url).length)) {
      best = stage;
    }
  }
  if (!best && pathname.startsWith("/dashboard/site")) best = stages.find((stage) => stage.id === "site");
  if (!best && pathname.startsWith("/dashboard/tenders/")) best = stages.find((stage) => stage.id === "tender");
  // The contract's payments page sits under the contract address; Payments is the closer stage.
  if (/\/contracts\/[^/]+\/payments(\/|$)/.test(pathname))
    best = stages.find((stage) => stage.id === "payments") ?? best;
  return { stage: best };
}

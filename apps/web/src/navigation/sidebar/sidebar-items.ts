import {
  Building2,
  Calculator,
  ClipboardCheck,
  ClipboardList,
  CreditCard,
  FileText,
  FolderOpen,
  GitCompareArrows,
  Handshake,
  History,
  LayoutDashboard,
  ListChecks,
  ListOrdered,
  type LucideIcon,
  MessagesSquare,
  Printer,
  ShieldCheck,
  TriangleAlert,
  Truck,
  Users,
  Wallet,
} from "lucide-react";

import { type DashboardLocale, dashboardMessages } from "@/lib/i18n/dashboard-locale";

export type NavBadge = "new" | "soon";

export interface NavAccessGrant {
  roleId: string;
  permissionIds: readonly string[];
}

interface NavAccessRequirement {
  roleId: string;
  permissionId: string;
}

interface NavVisibility {
  visibleForCompanyTypes?: readonly string[];
  visibleForGrants?: readonly NavAccessRequirement[];
}

export interface NavSubItem extends NavVisibility {
  id: string;
  title: string;
  url: string;
  icon?: LucideIcon;
  badge?: NavBadge;
  disabled?: boolean;
  newTab?: boolean;
}

interface NavItemBase extends NavVisibility {
  id: string;
  title: string;
  icon?: LucideIcon;
  badge?: NavBadge;
  disabled?: boolean;
  newTab?: boolean;
}

export interface NavMainLinkItem extends NavItemBase {
  url: string;
  subItems?: never;
}

export interface NavMainParentItem extends NavItemBase {
  subItems: NavSubItem[];
}

export type NavMainItem = NavMainLinkItem | NavMainParentItem;

export interface NavGroup {
  id: number;
  label?: string;
  items: NavMainItem[];
}

/** The project and contract currently open (from the page address, else the last choice). Workflow links follow them. */
export interface NavWorkContext {
  projectId?: string;
  contractId?: string;
}

const UUID = "[0-9a-fA-F-]{36}";
const PROJECT_PATH = new RegExp(`^/dashboard/projects/(${UUID})(?:/|$)`);
const CONTRACT_PATH = new RegExp(`^/dashboard/projects/(${UUID})/contracts/(${UUID})(?:/|$)`);

const SITE_PATH = /^\/dashboard\/site(?:\/|$)/;
// A project reached only through a tender opens on the tender page, which carries the project in the query too.
const TENDER_PATH = /^\/dashboard\/tenders\/[0-9a-fA-F-]{36}(?:\/|$)/;
const UUID_VALUE = new RegExp(`^${UUID}$`);

/** Site pages carry the project and contract in the query (`?projectId=…&contractId=…`) rather than the path. */
export function navWorkContextFromPath(
  pathname: string,
  search?: { get(name: string): string | null } | null,
): NavWorkContext {
  const contract = CONTRACT_PATH.exec(pathname);
  if (contract) return { projectId: contract[1], contractId: contract[2] };
  const project = PROJECT_PATH.exec(pathname);
  if (project) return { projectId: project[1] };
  if (search && (SITE_PATH.test(pathname) || TENDER_PATH.test(pathname))) {
    const projectId = search.get("projectId");
    const contractId = search.get("contractId");
    if (projectId && UUID_VALUE.test(projectId)) {
      return contractId && UUID_VALUE.test(contractId) ? { projectId, contractId } : { projectId };
    }
  }
  return {};
}

// Workflow entries without a project open point at the Overview and are shown disabled.
const PICK_A_PROJECT = "/dashboard/projects";

export const sidebarItems: NavGroup[] = [
  {
    id: 1,
    label: "Core",
    items: [
      {
        id: "projects",
        title: "Overview",
        url: "/dashboard",
        icon: LayoutDashboard,
      },
    ],
  },
  {
    id: 2,
    label: "Workflow",
    items: [
      {
        id: "drawings",
        title: "Drawings",
        url: PICK_A_PROJECT,
        icon: FolderOpen,
      },
      {
        id: "tender",
        title: "Tender",
        icon: ClipboardList,
        subItems: [
          {
            id: "this-project-tender",
            title: "This project's tender",
            url: PICK_A_PROJECT,
          },
          {
            id: "tenders",
            title: "My Tenders",
            url: "/dashboard/tenders",
            visibleForCompanyTypes: ["Contractor"],
            visibleForGrants: [{ roleId: "contractor-contracts-manager", permissionId: "tender.register" }],
          },
          {
            id: "browse-tenders",
            title: "Browse Tenders",
            url: "/dashboard/tenders/browse",
            visibleForCompanyTypes: ["Contractor"],
            visibleForGrants: [{ roleId: "contractor-contracts-manager", permissionId: "tender.register" }],
          },
          {
            id: "tender-setup",
            title: "Tender setup",
            url: "/dashboard/tenders/setup",
            visibleForCompanyTypes: ["Platform"],
            visibleForGrants: [{ roleId: "platform-tender-operations", permissionId: "tender.setup.manage" }],
          },
          {
            id: "tender-reviews",
            title: "Prequalification review",
            url: "/dashboard/tenders/review",
            visibleForCompanyTypes: ["Owner", "Client"],
            visibleForGrants: [
              { roleId: "owner-technical-evaluator", permissionId: "tender.prequalification.evaluate" },
            ],
          },
          {
            id: "tender-technical-reviews",
            title: "Technical bid review",
            url: "/dashboard/tenders/technical-review",
            visibleForCompanyTypes: ["Owner", "Client", "Consultant"],
            visibleForGrants: [
              { roleId: "owner-technical-evaluator", permissionId: "tender.evaluation.score" },
              { roleId: "owner-tender-committee-chair", permissionId: "tender.evaluation.score" },
              { roleId: "owner-tender-committee-member", permissionId: "tender.evaluation.score" },
              { roleId: "design-project-director", permissionId: "tender.evaluation.score" },
            ],
          },
          {
            id: "tender-openings",
            title: "Tender openings",
            url: "/dashboard/tenders/openings",
            visibleForCompanyTypes: ["Owner", "Client"],
            visibleForGrants: [
              { roleId: "owner-procurement-manager", permissionId: "tender.opening.configure" },
              { roleId: "owner-tender-committee-chair", permissionId: "tender.opening.attend" },
              { roleId: "owner-tender-committee-member", permissionId: "tender.opening.attend" },
            ],
          },
        ],
      },
      {
        id: "contract",
        title: "Contract",
        url: PICK_A_PROJECT,
        icon: Handshake,
      },
      {
        id: "site-command-center",
        title: "Inspections",
        url: "/dashboard/site",
        icon: ClipboardCheck,
        visibleForCompanyTypes: ["Owner", "Client", "Consultant", "Contractor"],
      },
      {
        id: "site-forms",
        title: "Site forms",
        url: "/dashboard/site/forms",
        icon: FileText,
        visibleForCompanyTypes: ["Owner", "Client", "Consultant", "Contractor"],
      },
      {
        id: "site-records",
        title: "Records to print",
        url: "/dashboard/site/records",
        icon: Printer,
        visibleForCompanyTypes: ["Owner", "Client", "Consultant", "Contractor"],
      },
      {
        id: "site-itp",
        title: "Inspection & test plan",
        url: "/dashboard/site/itp",
        icon: ListChecks,
        visibleForCompanyTypes: ["Owner", "Client", "Consultant", "Contractor"],
      },
      {
        id: "site-quality-report",
        title: "Monthly quality report",
        url: "/dashboard/site/quality-report",
        icon: ClipboardCheck,
        visibleForCompanyTypes: ["Owner", "Client", "Consultant", "Contractor"],
      },
      {
        id: "site-concrete",
        title: "Concrete poured",
        url: "/dashboard/site/concrete",
        icon: Truck,
        visibleForCompanyTypes: ["Owner", "Client", "Consultant", "Contractor"],
      },
      {
        id: "site-risks",
        title: "Risk register",
        url: "/dashboard/site/risks",
        icon: TriangleAlert,
        visibleForCompanyTypes: ["Owner", "Client", "Consultant", "Contractor"],
      },
      {
        id: "site-changes",
        title: "Change log",
        url: "/dashboard/site/changes",
        icon: GitCompareArrows,
        visibleForCompanyTypes: ["Owner", "Client", "Consultant", "Contractor"],
      },
      {
        id: "payments",
        title: "Payments",
        url: PICK_A_PROJECT,
        icon: Wallet,
      },
    ],
  },
  {
    id: 3,
    label: "Governance",
    items: [
      {
        id: "billing",
        title: "Subscription",
        url: "/dashboard/billing",
        icon: CreditCard,
      },
      {
        id: "team-chat",
        title: "Team chat",
        url: PICK_A_PROJECT,
        icon: MessagesSquare,
        visibleForCompanyTypes: ["Owner", "Client", "Consultant", "Contractor"],
      },
      {
        id: "activity-log",
        title: "Activity log",
        url: PICK_A_PROJECT,
        icon: History,
        visibleForCompanyTypes: ["Owner", "Client", "Consultant", "Contractor"],
      },
      {
        id: "access-administration",
        title: "Role access",
        url: "/dashboard/access",
        icon: ShieldCheck,
        visibleForCompanyTypes: ["Owner", "Consultant", "Contractor"],
      },
      {
        id: "company-members",
        title: "Company members",
        url: "/dashboard/company/members",
        icon: Users,
        visibleForCompanyTypes: ["Owner", "Consultant", "Contractor"],
      },
      {
        id: "company-profile",
        title: "Company profile",
        url: "/dashboard/company/profile",
        icon: Building2,
        visibleForCompanyTypes: ["Owner", "Consultant", "Contractor"],
      },
      // Spec 346: each company's private rate library and price build-ups (owner answer 9 Dec: private).
      {
        id: "company-rates",
        title: "Rate library",
        url: "/dashboard/company/rates",
        icon: Calculator,
        visibleForCompanyTypes: ["Contractor"],
      },
      {
        id: "company-price-buildups",
        title: "Price build-ups",
        url: "/dashboard/company/price-buildups",
        icon: ListOrdered,
        visibleForCompanyTypes: ["Contractor"],
      },
      {
        id: "platform-companies",
        title: "Customer companies",
        url: "/dashboard/platform/companies",
        icon: Building2,
        visibleForCompanyTypes: ["Platform"],
      },
    ],
  },
];

function isVisible(
  item: NavVisibility,
  companyTypes: readonly string[],
  accessGrants: readonly NavAccessGrant[],
): boolean {
  if (item.visibleForCompanyTypes && !item.visibleForCompanyTypes.some((type) => companyTypes.includes(type))) {
    return false;
  }
  return (
    !item.visibleForGrants ||
    item.visibleForGrants.some((requirement) =>
      accessGrants.some(
        (grant) => grant.roleId === requirement.roleId && grant.permissionIds.includes(requirement.permissionId),
      ),
    )
  );
}

function contractSubItems(locale: DashboardLocale, projectId: string, contractId: string): NavSubItem[] {
  const messages = dashboardMessages[locale].nav;
  const base = `/dashboard/projects/${encodeURIComponent(projectId)}/contracts/${encodeURIComponent(contractId)}`;
  return [
    { id: "contract-overview", title: messages.contractOverview, url: base },
    { id: "contract-draft", title: messages.contractDraft, url: `${base}/draft` },
    { id: "contract-handover", title: messages.contractHandover, url: `${base}/handover` },
    { id: "contract-team", title: messages.contractTeam, url: `${base}/team` },
    { id: "contract-appointments", title: messages.contractAppointments, url: `${base}/appointments` },
    { id: "contract-programme", title: messages.contractProgramme, url: `${base}/programme` },
    { id: "contract-completion", title: messages.contractCompletion, url: `${base}/completion` },
  ];
}

/** Points the project-scoped workflow entries at the open project or contract; without one they stay disabled. */
function withWorkContext(item: NavMainItem, locale: DashboardLocale, context: NavWorkContext): NavMainItem {
  const project = context.projectId ? `/dashboard/projects/${encodeURIComponent(context.projectId)}` : null;
  const contract =
    project && context.contractId ? `${project}/contracts/${encodeURIComponent(context.contractId)}` : null;

  // Tender is the only group with sub-entries; its project shortcut appears only when a project is open.
  if (item.subItems) {
    if (item.id !== "tender") return item;
    return {
      ...item,
      subItems: item.subItems.flatMap((sub) => {
        if (sub.id !== "this-project-tender") return [sub];
        return project ? [{ ...sub, url: `${project}#tender` }] : [];
      }),
    };
  }

  const link: NavMainLinkItem = item;
  switch (link.id) {
    case "drawings":
      return project ? { ...link, url: `${project}/design` } : { ...link, disabled: true };
    case "contract":
      if (context.projectId && context.contractId) {
        return {
          id: link.id,
          title: link.title,
          icon: link.icon,
          subItems: contractSubItems(locale, context.projectId, context.contractId),
        };
      }
      return project ? { ...link, url: `${project}#contracts` } : { ...link, disabled: true };
    case "payments":
      if (contract) return { ...link, url: `${contract}/payments` };
      return project ? { ...link, url: `${project}#contracts` } : { ...link, disabled: true };
    // Team chat belongs to one contract: it opens once a contract is open.
    case "team-chat":
      if (contract) return { ...link, url: `${contract}/chat` };
      return project ? { ...link, url: `${project}#contracts` } : { ...link, disabled: true };
    // The activity log belongs to one project; the API decides which companies' actions are shown.
    case "activity-log":
      return project ? { ...link, url: `${project}/activity` } : { ...link, disabled: true };
    // Site forms (owner request 2026-12-08) belong to one contract, like the Inspections page.
    case "site-forms":
    case "site-records":
    case "site-itp":
    case "site-quality-report":
    case "site-concrete":
    case "site-risks":
    case "site-changes":
      if (context.projectId && context.contractId) {
        return {
          ...link,
          url: `${link.url}?contractId=${encodeURIComponent(context.contractId)}&projectId=${encodeURIComponent(context.projectId)}`,
        };
      }
      // A chosen project without a contract still travels along, so the page and the picker keep it.
      return context.projectId ? { ...link, url: `${link.url}?projectId=${encodeURIComponent(context.projectId)}` } : link;
    case "site-command-center":
      if (context.projectId && context.contractId) {
        return {
          ...link,
          url: `/dashboard/site?contractId=${encodeURIComponent(context.contractId)}&projectId=${encodeURIComponent(context.projectId)}`,
        };
      }
      return context.projectId ? { ...link, url: `/dashboard/site?projectId=${encodeURIComponent(context.projectId)}` } : link;
    default:
      return link;
  }
}

export function sidebarItemsFor(
  locale: DashboardLocale,
  companyTypes: readonly string[] = [],
  accessGrants: readonly NavAccessGrant[] = [],
  context: NavWorkContext = {},
  // Owner decision 2026-12-09: Team chat is hidden once the chosen contract's chat is known to be closed to this person.
  options: { hideTeamChat?: boolean } = {},
): NavGroup[] {
  const messages = dashboardMessages[locale].nav;
  const groupLabels: Record<string, string> = {
    Core: messages.core,
    Workflow: messages.workflow,
    Governance: messages.governance,
  };
  const titles: Record<string, string> = {
    projects: messages.overview,
    drawings: messages.drawings,
    tender: messages.tender,
    "this-project-tender": messages.thisProjectTender,
    contract: messages.contract,
    "site-command-center": messages.workflowInspections,
    "site-forms": messages.siteForms,
    "site-records": messages.siteRecords,
    "site-itp": messages.siteItp,
    "site-quality-report": messages.siteQualityReport,
    "site-concrete": messages.siteConcrete,
    "site-risks": messages.siteRisks,
    "site-changes": messages.siteChanges,
    payments: messages.payments,
    tenders: messages.myTenders,
    "browse-tenders": messages.browseTenders,
    "tender-setup": messages.setup,
    "tender-reviews": messages.prequalification,
    "tender-technical-reviews": messages.technicalReview,
    "tender-openings": messages.openings,
    billing: messages.subscription,
    "team-chat": messages.teamChat,
    "activity-log": messages.activityLog,
    "access-administration": messages.roleAccess,
    "company-members": messages.companyMembers,
    "company-profile": messages.companyProfile,
    "company-rates": messages.companyRates,
    "company-price-buildups": messages.companyPriceBuildups,
    "platform-companies": messages.platformCompanies,
  };
  return sidebarItems
    .map((group) => ({
      ...group,
      label: group.label ? groupLabels[group.label] : undefined,
      items: group.items
        .filter((item) => isVisible(item, companyTypes, accessGrants))
        .filter((item) => !(options.hideTeamChat && item.id === "team-chat"))
        .map((item) => withWorkContext(item, locale, context))
        .flatMap((item): NavMainItem[] => {
          const title = titles[item.id] ?? item.title;
          if (!item.subItems) return [{ ...item, title }];
          const subItems = item.subItems
            .filter((sub) => isVisible(sub, companyTypes, accessGrants))
            .map((sub) => ({ ...sub, title: titles[sub.id] ?? sub.title }));
          return subItems.length > 0 ? [{ ...item, title, subItems }] : [];
        }),
    }))
    .filter((group) => group.items.length > 0);
}

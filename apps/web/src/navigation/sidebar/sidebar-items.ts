import {
  AlarmClockPlus,
  Building2,
  Calculator,
  CalendarCheck,
  CalendarOff,
  CreditCard,
  FolderOpen,
  Gavel,
  Hammer,
  HandCoins,
  House,
  IdCard,
  LifeBuoy,
  ListOrdered,
  type LucideIcon,
  NotebookTabs,
  ShieldCheck,
  ShoppingCart,
  Truck,
  Users,
  UsersRound,
  Warehouse,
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
  /** All costs: left out for the contractor jobs that see none, unless they hold a cost job too; the API refuses them. */
  showsCosts?: boolean;
  /** Left out when the dashboard layout adds this marker: the server refused the page to this person. */
  hiddenForGrant?: NavAccessRequirement;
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

// Owner pick 10 Dec 2026 ("Yes, one menu"): the side menu is the same on every page. These entries are always there:
// the person's own work on top and the company pages at the bottom. The chosen project's stages (project-route.ts)
// sit between the two under the project's name. Nothing is ever shown locked.
export const sidebarItems: NavGroup[] = [
  {
    id: 1,
    label: "Work",
    items: [
      {
        id: "projects",
        title: "Home",
        url: "/dashboard",
        icon: House,
      },
      {
        id: "projects-list",
        title: "Projects",
        url: "/dashboard/projects",
        icon: FolderOpen,
      },
      {
        id: "tender",
        // The person's own tender lists across projects; named in the plural so it is not taken for a project's
        // Tender stage, which sits in the same menu.
        title: "Tenders",
        icon: Gavel,
        subItems: [
          {
            id: "tenders",
            title: "My Tenders",
            url: "/dashboard/tenders",
            visibleForCompanyTypes: ["Contractor"],
            visibleForGrants: [
              { roleId: "contractor-contracts-manager", permissionId: "tender.register" },
              { roleId: "contractor-estimator", permissionId: "tender.documents.read" },
            ],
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
      // Owner request 18 Dec 2026: the company's library has its own clear place in the menu, under the person's work,
      // not at the bottom of the Company pages. Spec 346/359: each company's own library, never shown to another.
      {
        id: "library",
        title: "Library",
        icon: Calculator,
        visibleForCompanyTypes: ["Owner", "Client", "Consultant", "Contractor"],
        // Owner answer 23 Dec 2026: storekeepers do not see the company's unit prices.
        hiddenForGrant: { roleId: "company-prices", permissionId: "company.prices.closed" },
        subItems: [
          {
            id: "company-rates",
            title: "Work items & rates",
            url: "/dashboard/company/rates",
            visibleForCompanyTypes: ["Owner", "Client", "Consultant", "Contractor"],
          },
          {
            id: "company-price-buildups",
            title: "Price build-ups",
            url: "/dashboard/company/price-buildups",
            icon: ListOrdered,
            visibleForCompanyTypes: ["Contractor"],
            // Spec 364: these pages are all costs, which site people and document controllers never see.
            showsCosts: true,
          },
        ],
      },
      // Spec 366: a contractor's own stores. Listed only for the roles that can open the page; the company
      // administrator, who has no role grant, is added by the dashboard layout.
      {
        id: "stock",
        title: "Site stores",
        url: "/dashboard/company/stock",
        icon: Warehouse,
        visibleForCompanyTypes: ["Contractor"],
        visibleForGrants: [
          { roleId: "contractor-storekeeper", permissionId: "stock.store.keep" },
          { roleId: "contractor-director", permissionId: "contract.read" },
          { roleId: "contractor-site-manager", permissionId: "contract.read" },
          { roleId: "contractor-site-engineer", permissionId: "contract.read" },
          { roleId: "company-administrator", permissionId: "stock.store.open" },
        ],
      },
    ],
  },
  {
    id: 2,
    label: "Company",
    items: [
      {
        id: "company-members",
        title: "Company members",
        url: "/dashboard/company/members",
        icon: Users,
        visibleForCompanyTypes: ["Owner", "Consultant", "Contractor"],
      },
      // Spec 368: listed while HR is on, and to the company administrator while it is off (the dashboard layout adds the
      // marker). What a person sees on the page is decided by the server.
      {
        id: "company-people",
        title: "People",
        url: "/dashboard/company/people",
        icon: IdCard,
        visibleForCompanyTypes: ["Owner", "Consultant", "Contractor"],
        visibleForGrants: [{ roleId: "company-people", permissionId: "company.people.open" }],
      },
      // Spec 371: attendance on site and in the office; the marker is added by the dashboard layout.
      {
        id: "company-attendance",
        title: "Attendance",
        url: "/dashboard/company/attendance",
        icon: CalendarCheck,
        visibleForCompanyTypes: ["Owner", "Consultant", "Contractor"],
        visibleForGrants: [{ roleId: "company-attendance", permissionId: "company.attendance.open" }],
      },
      // Spec 377: leave of the company's own people; the marker is added by the dashboard layout.
      {
        id: "company-leave",
        title: "Leave",
        url: "/dashboard/company/leave",
        icon: CalendarOff,
        visibleForCompanyTypes: ["Owner", "Consultant", "Contractor"],
        visibleForGrants: [{ roleId: "company-leave", permissionId: "company.leave.open" }],
      },
      // Spec 378: overtime of the company's own people; the marker is added by the dashboard layout.
      {
        id: "company-overtime",
        title: "Overtime",
        url: "/dashboard/company/overtime",
        icon: AlarmClockPlus,
        visibleForCompanyTypes: ["Owner", "Consultant", "Contractor"],
        visibleForGrants: [{ roleId: "company-overtime", permissionId: "company.overtime.open" }],
      },
      // Spec 379: loans of the company's own people; the marker is added by the dashboard layout.
      {
        id: "company-loans",
        title: "Loans and advances",
        url: "/dashboard/company/loans",
        icon: HandCoins,
        visibleForCompanyTypes: ["Owner", "Consultant", "Contractor"],
        visibleForGrants: [{ roleId: "company-loans", permissionId: "company.loans.open" }],
      },
      // Spec 373: a contractor's daily-paid workers; the marker is added by the dashboard layout.
      {
        id: "company-workers",
        title: "Daily workers",
        url: "/dashboard/company/workers",
        icon: Hammer,
        visibleForCompanyTypes: ["Contractor"],
        visibleForGrants: [{ roleId: "company-workers", permissionId: "company.workers.open" }],
      },
      // Spec 370: a contractor's own books. The dashboard layout adds the marker when the server lets the person in.
      {
        id: "accounting",
        title: "Accounting",
        url: "/dashboard/company/accounting",
        icon: NotebookTabs,
        visibleForCompanyTypes: ["Contractor"],
        visibleForGrants: [{ roleId: "company-accounting", permissionId: "accounting.open" }],
      },
      {
        id: "company-profile",
        title: "Company profile",
        url: "/dashboard/company/profile",
        icon: Building2,
        visibleForCompanyTypes: ["Owner", "Consultant", "Contractor"],
      },
      // Spec 364: the contractor's suppliers and buying rules, for its Directors and Buyers only.
      {
        id: "company-purchasing",
        title: "Purchasing",
        url: "/dashboard/company/purchasing",
        icon: ShoppingCart,
        visibleForCompanyTypes: ["Contractor"],
        visibleForGrants: [
          { roleId: "contractor-director", permissionId: "contract.read" },
          { roleId: "contractor-buyer", permissionId: "purchasing.read" },
        ],
      },
      // Spec 367 (owner decisions 23 Dec 2026): a contractor's own machines, never shown to another company.
      {
        id: "company-equipment",
        title: "Equipment",
        url: "/dashboard/company/equipment",
        icon: Truck,
        visibleForCompanyTypes: ["Contractor"],
      },
      {
        id: "company-team",
        title: "Your team",
        url: "/dashboard/company/team",
        icon: UsersRound,
        visibleForCompanyTypes: ["Owner", "Consultant", "Contractor"],
      },
      {
        id: "access-administration",
        title: "Role access",
        url: "/dashboard/access",
        icon: ShieldCheck,
        visibleForCompanyTypes: ["Owner", "Consultant", "Contractor"],
      },
      {
        id: "billing",
        title: "Subscription",
        url: "/dashboard/billing",
        icon: CreditCard,
      },
      {
        id: "platform-companies",
        title: "Customer companies",
        url: "/dashboard/platform/companies",
        icon: Building2,
        visibleForCompanyTypes: ["Platform"],
      },
      // UX plan step 6 (owner request 11 Dec 2026): a guide for each job, for everyone.
      {
        id: "help",
        title: "Help and guides",
        url: "/dashboard/help",
        icon: LifeBuoy,
      },
    ],
  },
];

const NO_COST_JOBS = ["contractor-site-manager", "contractor-site-engineer", "contractor-document-controller"];
const COST_JOBS = ["contractor-director", "contractor-contracts-manager", "contractor-estimator", "contractor-buyer"];

function isVisible(
  item: NavVisibility,
  companyTypes: readonly string[],
  accessGrants: readonly NavAccessGrant[],
): boolean {
  if (item.visibleForCompanyTypes && !item.visibleForCompanyTypes.some((type) => companyTypes.includes(type))) {
    return false;
  }
  const holds = (jobs: string[]) => accessGrants.some((grant) => jobs.includes(grant.roleId));
  if (item.showsCosts && holds(NO_COST_JOBS) && !holds(COST_JOBS)) return false;
  const { hiddenForGrant } = item;
  if (
    hiddenForGrant &&
    accessGrants.some(
      (grant) => grant.roleId === hiddenForGrant.roleId && grant.permissionIds.includes(hiddenForGrant.permissionId),
    )
  ) {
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

export function sidebarItemsFor(
  locale: DashboardLocale,
  companyTypes: readonly string[] = [],
  accessGrants: readonly NavAccessGrant[] = [],
  // Kept for callers; project pages are listed by projectRouteFor, not here.
  _context: NavWorkContext = {},
  _options: { hideTeamChat?: boolean } = {},
): NavGroup[] {
  const messages = dashboardMessages[locale].nav;
  const groupLabels: Record<string, string> = {
    Work: messages.myWork,
    Company: messages.companyGroup,
  };
  const titles: Record<string, string> = {
    projects: messages.home,
    "projects-list": messages.projectsList,
    drawings: messages.drawings,
    tender: messages.tendersList,
    "this-project-tender": messages.thisProjectTender,
    contract: messages.contract,
    "site-command-center": messages.workflowInspections,
    "site-forms": messages.siteForms,
    "site-records": messages.siteRecords,
    "site-itp": messages.siteItp,
    "site-quality-report": messages.siteQualityReport,
    "site-concrete": messages.siteConcrete,
    "site-risks": messages.siteRisks,
    "site-staff-tasks": messages.siteStaffTasks,
    "site-machines": messages.siteMachines,
    "site-material-requests": messages.siteMaterialRequests,
    "site-price-requests": messages.sitePriceRequests,
    "site-purchase-orders": messages.sitePurchaseOrders,
    "site-deliveries": messages.siteDeliveries,
    "site-machine-papers": messages.siteMachinePapers,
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
    "company-people": messages.companyPeople,
    "company-attendance": messages.companyAttendance,
    "company-leave": messages.companyLeave,
    "company-overtime": messages.companyOvertime,
    "company-loans": messages.companyLoans,
    "company-workers": messages.companyWorkers,
    accounting: messages.accounting,
    "company-profile": messages.companyProfile,
    "company-equipment": messages.companyEquipment,
    "company-team": messages.companyTeam,
    library: messages.library,
    "company-rates": messages.companyRates,
    "company-purchasing": messages.companyPurchasing,
    "company-price-buildups": messages.companyPriceBuildups,
    stock: messages.stock,
    "platform-companies": messages.platformCompanies,
    help: messages.help,
  };
  return sidebarItems
    .map((group) => ({
      ...group,
      label: group.label ? groupLabels[group.label] : undefined,
      items: group.items
        .filter((item) => isVisible(item, companyTypes, accessGrants))
        .flatMap((item): NavMainItem[] => {
          const title = titles[item.id] ?? item.title;
          if (!item.subItems) return [{ ...item, title }];
          const subItems = item.subItems
            .filter((sub) => isVisible(sub, companyTypes, accessGrants))
            .map((sub) => ({ ...sub, title: titles[sub.id] ?? sub.title }));
          // Owner request 18 Dec 2026: a Library with one page (owners and consultants) is one plain link, not a fold.
          if (item.id === "library" && subItems.length === 1) {
            const { subItems: _pages, ...link } = item;
            return [{ ...link, title, url: subItems[0].url }];
          }
          return subItems.length > 0 ? [{ ...item, title, subItems }] : [];
        }),
    }))
    .filter((group) => group.items.length > 0);
}

import { ClipboardCheck, ClipboardList, CreditCard, FolderOpen, type LucideIcon, Settings, ShieldCheck } from "lucide-react";

import { type DashboardLocale, dashboardMessages } from "@/lib/i18n/dashboard-locale";

export type NavBadge = "new" | "soon";

export interface NavSubItem {
  id: string;
  title: string;
  url: string;
  icon?: LucideIcon;
  badge?: NavBadge;
  disabled?: boolean;
  newTab?: boolean;
}

interface NavItemBase {
  id: string;
  title: string;
  icon?: LucideIcon;
  badge?: NavBadge;
  disabled?: boolean;
  newTab?: boolean;
  visibleForCompanyTypes?: readonly string[];
  visibleForPermissions?: readonly string[];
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

export const sidebarItems: NavGroup[] = [
  {
    id: 1,
    label: "Workspace",
    items: [
      {
        id: "projects",
        title: "Projects",
        url: "/dashboard/projects",
        icon: FolderOpen,
      },
      {
        id: "site-command-center",
        title: "Site command center",
        url: "/dashboard/site",
        icon: ClipboardCheck,
        visibleForCompanyTypes: ["Owner", "Client", "Consultant", "Contractor"],
      },
    ],
  },
  {
    id: 2,
    label: "Procurement",
    items: [
      {
        id: "tenders",
        title: "My Tenders",
        url: "/dashboard/tenders",
        icon: ClipboardList,
        visibleForCompanyTypes: ["Contractor"],
        visibleForPermissions: ["tender.register"],
      },
      {
        id: "browse-tenders",
        title: "Browse Tenders",
        url: "/dashboard/tenders/browse",
        icon: ClipboardList,
        visibleForCompanyTypes: ["Contractor"],
        visibleForPermissions: ["tender.register"],
      },
      {
        id: "tender-setup",
        title: "Tender setup",
        url: "/dashboard/tenders/setup",
        icon: ClipboardList,
        visibleForCompanyTypes: ["Platform"],
        visibleForPermissions: ["tender.setup.manage"],
      },
      {
        id: "tender-reviews",
        title: "Prequalification review",
        url: "/dashboard/tenders/review",
        icon: ClipboardList,
        visibleForCompanyTypes: ["Owner", "Client"],
        visibleForPermissions: ["tender.prequalification.evaluate"],
      },
      {
        id: "tender-technical-reviews",
        title: "Technical bid review",
        url: "/dashboard/tenders/technical-review",
        icon: ClipboardCheck,
        visibleForCompanyTypes: ["Owner", "Client", "Consultant"],
        visibleForPermissions: ["tender.evaluation.score"],
      },
      {
        id: "tender-openings",
        title: "Tender openings",
        url: "/dashboard/tenders/openings",
        icon: ClipboardList,
        visibleForCompanyTypes: ["Owner", "Client"],
        visibleForPermissions: ["tender.opening.configure", "tender.opening.attend"],
      },
    ],
  },
  {
    id: 3,
    label: "Administration",
    items: [
      {
        id: "access-administration",
        title: "Access administration",
        url: "/dashboard/access",
        icon: ShieldCheck,
        visibleForCompanyTypes: ["Owner"],
      },
    ],
  },
  {
    id: 4,
    label: "Account",
    items: [
      {
        id: "account-settings",
        title: "Account settings",
        url: "/dashboard/account",
        icon: Settings,
      },
      {
        id: "billing",
        title: "Company billing",
        url: "/dashboard/billing",
        icon: CreditCard,
      },
    ],
  },
];

export function sidebarItemsFor(
  locale: DashboardLocale,
  companyTypes: readonly string[] = [],
  permissionIds: readonly string[] = [],
): NavGroup[] {
  const messages = dashboardMessages[locale].nav;
  const groupLabels: Record<string, string> = {
    Workspace: messages.workspace,
    Procurement: messages.procurement,
    Administration: messages.administration,
    Account: messages.account,
  };
  const titles: Record<string, string> = {
    projects: messages.projects,
    "site-command-center": messages.siteCommandCenter,
    tenders: messages.myTenders,
    "browse-tenders": messages.browseTenders,
    "tender-setup": messages.setup,
    "tender-reviews": messages.prequalification,
    "tender-technical-reviews": messages.technicalReview,
    "tender-openings": messages.openings,
    "access-administration": messages.accessAdministration,
    "account-settings": messages.accountSettings,
    billing: messages.billing,
  };
  return sidebarItems
    .map((group) => ({
      ...group,
      label: group.label ? groupLabels[group.label] : undefined,
      items: group.items
        .filter((item) => !item.visibleForCompanyTypes || item.visibleForCompanyTypes.some((type) => companyTypes.includes(type)))
        .filter((item) => !item.visibleForPermissions || item.visibleForPermissions.some((permission) => permissionIds.includes(permission)))
        .map((item) => ({ ...item, title: titles[item.id] ?? item.title })),
    }))
    .filter((group) => group.items.length > 0);
}

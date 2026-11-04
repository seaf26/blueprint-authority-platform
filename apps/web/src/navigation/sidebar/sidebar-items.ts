import { ClipboardCheck, ClipboardList, CreditCard, FolderOpen, type LucideIcon, Settings } from "lucide-react";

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
        url: "/dashboard/default",
        icon: FolderOpen,
      },
      {
        id: "site-command-center",
        title: "Site command center",
        url: "/dashboard/site",
        icon: ClipboardCheck,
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
      },
      {
        id: "browse-tenders",
        title: "Browse Tenders",
        url: "/dashboard/tenders/browse",
        icon: ClipboardList,
      },
      {
        id: "tender-setup",
        title: "Tender setup",
        url: "/dashboard/tenders/setup",
        icon: ClipboardList,
      },
      {
        id: "tender-reviews",
        title: "Prequalification review",
        url: "/dashboard/tenders/review",
        icon: ClipboardList,
      },
      {
        id: "tender-technical-reviews",
        title: "Technical bid review",
        url: "/dashboard/tenders/technical-review",
        icon: ClipboardCheck,
      },
      {
        id: "tender-openings",
        title: "Tender openings",
        url: "/dashboard/tenders/openings",
        icon: ClipboardList,
      },
    ],
  },
  {
    id: 3,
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

export function sidebarItemsFor(locale: DashboardLocale): NavGroup[] {
  const messages = dashboardMessages[locale].nav;
  const groupLabels: Record<string, string> = {
    Workspace: messages.workspace,
    Procurement: messages.procurement,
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
    "account-settings": messages.accountSettings,
    billing: messages.billing,
  };
  return sidebarItems.map((group) => ({
    ...group,
    label: group.label ? groupLabels[group.label] : undefined,
    items: group.items.map((item) => ({ ...item, title: titles[item.id] ?? item.title })),
  }));
}

import { ClipboardCheck, ClipboardList, CreditCard, FolderOpen, type LucideIcon } from "lucide-react";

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
        id: "site-inspections",
        title: "Site inspections",
        url: "/dashboard/site",
        icon: ClipboardCheck,
      },
      {
        id: "tenders",
        title: "My Tenders",
        url: "/dashboard/tenders",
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
      {
        id: "billing",
        title: "Company billing",
        url: "/dashboard/billing",
        icon: CreditCard,
      },
    ],
  },
];

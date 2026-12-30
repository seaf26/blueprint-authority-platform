"use client";

import * as React from "react";

import { usePathname, useRouter } from "next/navigation";

import {
  CalendarRange,
  CircleHelp,
  ClipboardCheck,
  FilePen,
  FileText,
  FolderPlus,
  Gavel,
  Layers,
  ListChecks,
  type LucideIcon,
  MessagesSquare,
  NotebookPen,
  Package,
  Plus,
  Receipt,
  Ruler,
  TriangleAlert,
  Users,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { type QuickCreateItemId, quickCreateCopy } from "@/lib/i18n/quick-create-copy";
import type { ProjectRouteStage } from "@/navigation/sidebar/project-route";
import type { NavAccessGrant } from "@/navigation/sidebar/sidebar-items";

import { useProjectRoute } from "../sidebar/project-route-store";

type GroupId = "projectGroup" | "tenderGroup" | "siteGroup" | "contractGroup";

type CreateItem = { id: QuickCreateItemId; group: GroupId; url: string; icon: LucideIcon };

/**
 * Where each thing is created. `page` names a page of the open project's menu (or `stage:<id>`), so an item shows only
 * when the menu already lets this person open that page. `hash` opens one create form on the Site page.
 * `needs`: the person must hold one of these permissions (when their permissions are known).
 */
const PROJECT_ITEMS: ReadonlyArray<{
  id: QuickCreateItemId;
  group: GroupId;
  icon: LucideIcon;
  page: string;
  hash?: string;
  needs?: readonly string[];
  siteTeam?: boolean;
}> = [
  {
    id: "inspection",
    group: "siteGroup",
    icon: ClipboardCheck,
    page: "site-command-center",
    hash: "site-inspection-request",
    needs: ["site.ir.submit"],
    siteTeam: true,
  },
  {
    id: "rfi",
    group: "siteGroup",
    icon: CircleHelp,
    page: "site-command-center",
    hash: "site-rfi-form",
    needs: ["site.rfi.submit"],
    siteTeam: true,
  },
  {
    id: "shopDrawing",
    group: "siteGroup",
    icon: Ruler,
    page: "site-command-center",
    hash: "site-contractor-drawing-form",
    needs: ["site.drawing.submit"],
    siteTeam: true,
  },
  {
    id: "dailyReport",
    group: "siteGroup",
    icon: NotebookPen,
    page: "site-command-center",
    hash: "site-daily-progress-report",
    needs: ["site.daily-report.submit"],
    siteTeam: true,
  },
  {
    id: "meeting",
    group: "siteGroup",
    icon: MessagesSquare,
    page: "site-command-center",
    hash: "site-meeting-minutes",
    needs: ["site.meeting.issue"],
    siteTeam: true,
  },
  // Spec 364: the contractor's site people, who also send shop drawings.
  {
    id: "materialRequest",
    group: "siteGroup",
    icon: Package,
    page: "site-command-center",
    hash: "site-material-request",
    needs: ["site.drawing.submit"],
    siteTeam: true,
  },
  { id: "siteForm", group: "siteGroup", icon: FileText, page: "site-forms", siteTeam: true },
  { id: "task", group: "siteGroup", icon: Users, page: "site-staff-tasks", siteTeam: true },
  { id: "itp", group: "siteGroup", icon: ListChecks, page: "site-itp", siteTeam: true },
  { id: "concrete", group: "siteGroup", icon: Layers, page: "site-concrete", siteTeam: true },
  { id: "risk", group: "siteGroup", icon: TriangleAlert, page: "site-risks", siteTeam: true },
  { id: "change", group: "siteGroup", icon: FilePen, page: "site-changes", siteTeam: true },
  { id: "payment", group: "contractGroup", icon: Receipt, page: "stage:payments", needs: ["payments.ipc.submit"] },
  {
    id: "programme",
    group: "contractGroup",
    icon: CalendarRange,
    page: "contract-programme",
    needs: ["contract.programme.submit"],
  },
  {
    id: "handover",
    group: "contractGroup",
    icon: FileText,
    page: "contract-handover",
    needs: ["contract.handover.create"],
  },
  {
    id: "tenderQuestion",
    group: "tenderGroup",
    icon: CircleHelp,
    page: "tender-documents",
    needs: ["tender.clarification.submit"],
  },
];

// Site records are written by the site team (consultant and contractor); owner staff read them. Owner gap 11 Dec 2026.
const SITE_TEAM = ["Consultant", "Contractor"];
const OWNER_SIDE = ["Owner", "Client"];
// The API lets only the owner's procurement manager start a tender (ListProjectTenders canCreate).
const TENDER_CREATOR_ROLE = "owner-procurement-manager";

export function quickCreateItems(
  stages: readonly ProjectRouteStage[],
  companyTypes: readonly string[],
  accessGrants: readonly NavAccessGrant[],
): CreateItem[] {
  const held = accessGrants.flatMap((grant) => grant.permissionIds);
  const known = held.length > 0;
  // With no permissions listed we cannot tell, so the item stays; the page itself still checks (as search does).
  const holds = (needs?: readonly string[]) =>
    !needs || !known || needs.some((permission) => held.includes(permission));
  const siteTeam = companyTypes.some((type) => SITE_TEAM.includes(type));
  const ownerSide = companyTypes.some((type) => OWNER_SIDE.includes(type));

  const urls = new Map<string, string>();
  for (const stage of stages) {
    if (stage.needsContract) continue;
    urls.set(`stage:${stage.id}`, stage.url);
    for (const page of stage.pages) urls.set(page.id, page.url);
  }
  // Site forms belong to one contract; with none chosen the Site page has nothing to file them against.
  const contractChosen = stages.some((stage) => stage.id === "contract" && !stage.needsContract);

  const items: CreateItem[] = [];
  const canCreateProject = known ? held.includes("project.create") : ownerSide;
  if (canCreateProject) {
    items.push({ id: "project", group: "projectGroup", icon: FolderPlus, url: "/dashboard/projects/new" });
  }
  const tenderStage = stages.find((stage) => stage.id === "tender");
  const tenderCreator = accessGrants.some((grant) => grant.roleId === TENDER_CREATOR_ROLE);
  if (tenderStage && ownerSide && tenderCreator && /\/tenders$/.test(tenderStage.url)) {
    items.push({ id: "tender", group: "tenderGroup", icon: Gavel, url: `${tenderStage.url}/new` });
  }
  for (const item of PROJECT_ITEMS) {
    if (item.siteTeam && (!siteTeam || !contractChosen)) continue;
    if (!holds(item.needs)) continue;
    const url = urls.get(item.page);
    if (!url) continue;
    items.push({ id: item.id, group: item.group, icon: item.icon, url: item.hash ? `${url}#${item.hash}` : url });
  }
  return items;
}

const GROUP_ORDER: readonly GroupId[] = ["siteGroup", "contractGroup", "tenderGroup", "projectGroup"];

/** Owner request 15 Dec 2026: one "+" button in the top bar to start any record the person may create. */
export function QuickCreateMenu({
  locale,
  companyTypes,
  accessGrants,
  floating = false,
}: {
  locale: DashboardLocale;
  companyTypes: readonly string[];
  accessGrants: readonly NavAccessGrant[];
  /** Phones (owner request 15 Dec 2026): a round button in the bottom corner, in thumb reach; the top bar is full. */
  floating?: boolean;
}) {
  const copy = quickCreateCopy[locale];
  const router = useRouter();
  const pathname = usePathname();
  const stages = useProjectRoute();
  const items = React.useMemo(
    () => quickCreateItems(stages, companyTypes, accessGrants),
    [stages, companyTypes, accessGrants],
  );
  const siteWaitsForContract =
    companyTypes.some((type) => SITE_TEAM.includes(type)) &&
    stages.some((stage) => stage.id === "site") &&
    !stages.some((stage) => stage.id === "contract" && !stage.needsContract);

  if (items.length === 0 && !siteWaitsForContract) return null;

  const open = (url: string) => {
    const [path, hash] = url.split("#", 2) as [string, string | undefined];
    // Already on that page: change only the #part, so the page opens the chosen form (it listens for hash changes).
    if (hash && path.split("?", 1)[0] === pathname) {
      window.location.hash = hash;
      return;
    }
    router.push(url);
  };

  const groups = GROUP_ORDER.map((group) => ({ group, items: items.filter((item) => item.group === group) })).filter(
    ({ items: groupItems }) => groupItems.length > 0,
  );

  return (
    <DropdownMenu dir={locale === "ar" ? "rtl" : "ltr"}>
      <DropdownMenuTrigger asChild>
        {floating ? (
          <Button
            aria-label={copy.title}
            className="fixed end-4 bottom-[calc(1rem+env(safe-area-inset-bottom))] z-40 h-12 rounded-full px-5 shadow-lg md:hidden"
            title={copy.title}
          >
            <Plus aria-hidden="true" />
            {copy.button}
          </Button>
        ) : (
          <Button aria-label={copy.title} className="hidden md:inline-flex" size="sm" title={copy.title}>
            <Plus aria-hidden="true" />
            {copy.button}
          </Button>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-[70vh] w-64 overflow-y-auto" side={floating ? "top" : "bottom"}>
        <DropdownMenuLabel>{copy.title}</DropdownMenuLabel>
        {groups.map(({ group, items: groupItems }) => (
          <React.Fragment key={group}>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuLabel className="text-muted-foreground text-xs font-normal">{copy[group]}</DropdownMenuLabel>
              {groupItems.map((item) => (
                <DropdownMenuItem key={item.id} onSelect={() => open(item.url)}>
                  <item.icon aria-hidden="true" />
                  {copy.items[item.id]}
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
          </React.Fragment>
        ))}
        {siteWaitsForContract ? (
          <>
            <DropdownMenuSeparator />
            <p className="text-muted-foreground px-2 py-1.5 text-xs">{copy.pickContract}</p>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

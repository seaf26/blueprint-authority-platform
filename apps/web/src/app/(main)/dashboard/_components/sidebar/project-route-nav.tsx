"use client";

import { useEffect } from "react";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";

import {
  ArrowLeft,
  ClipboardList,
  FolderOpen,
  Handshake,
  HardHat,
  History,
  LayoutDashboard,
  type LucideIcon,
  Wallet,
} from "lucide-react";

import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { type DashboardLocale, dashboardMessages } from "@/lib/i18n/dashboard-locale";
import type { ProjectReach } from "@/navigation/sidebar/project-reach.mjs";
import {
  activeRouteOf,
  isRoutePageActive,
  type ProjectStageId,
  projectRouteFor,
} from "@/navigation/sidebar/project-route";
import { soleContractOf } from "@/navigation/sidebar/remembered-work-context.mjs";

import { ContractMenu } from "../header/place-bar";
import { useProjectContracts } from "../use-project-contracts";
import { useChooseWorkContext, useLeaveProject, useWorkContext } from "../work-context";
import { useNavCounts } from "./use-nav-counts";
import { useTeamChatAccess } from "./use-team-chat-access";

const STAGE_ICONS: Record<ProjectStageId, LucideIcon> = {
  overview: LayoutDashboard,
  design: FolderOpen,
  tender: ClipboardList,
  contract: Handshake,
  site: HardHat,
  payments: Wallet,
  records: History,
};

/**
 * Owner pick 9 Dec 2026: inside a project the sidebar is the project's route. Stages sit on one line in lifecycle
 * order; the stage you are in is marked on the line and its pages open under it.
 */
export function ProjectRouteNav({
  locale,
  companyTypes,
  project,
}: {
  locale: DashboardLocale;
  companyTypes: readonly string[];
  project: { id: string; label: string; reach: ProjectReach };
}) {
  const copy = dashboardMessages[locale].nav;
  const pathname = usePathname();
  const router = useRouter();
  const context = useWorkContext();
  const choose = useChooseWorkContext();
  const leaveProject = useLeaveProject();
  const contracts = useProjectContracts(project.id);
  const canReadTeamChat = useTeamChatAccess(context.contractId);
  const counts = useNavCounts(context.contractId);
  const { state, isMobile, setOpenMobile } = useSidebar();
  const rail = state === "collapsed" && !isMobile;

  // A project with one obvious contract opens on it, so its contract, site and payment pages are one click away.
  const sole = contracts ? soleContractOf(contracts) : undefined;
  useEffect(() => {
    if (sole && !context.contractId && context.projectId === project.id)
      choose({ projectId: project.id, contractId: sole });
  }, [sole, context.contractId, context.projectId, project.id, choose]);

  const stages = projectRouteFor(locale, {
    projectId: project.id,
    contractId: context.contractId,
    companyTypes,
    reach: project.reach,
    hideTeamChat: canReadTeamChat === false,
  }).filter((stage) => !(stage.needsContract && contracts !== null && contracts.length === 0));
  const active = activeRouteOf(stages, pathname);

  const leave = () => {
    leaveProject();
    setOpenMobile(false);
    router.push("/dashboard");
  };

  return (
    <>
      <SidebarGroup className="pb-0">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton onClick={leave} tooltip={copy.allMyWork} className="text-muted-foreground">
              <ArrowLeft className="rtl:rotate-180" aria-hidden="true" />
              <span>{copy.allMyWork}</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
        <div className="px-2 pt-3 pb-1 group-data-[collapsible=icon]:hidden">
          <p className="text-sidebar-foreground text-[0.9375rem] leading-5 font-semibold">
            <bdi dir="auto">{project.label}</bdi>
          </p>
          {contracts && contracts.length > 1 && project.reach.kind !== "tender" ? (
            // The header names the contract on wider screens; on a phone this is where it is switched.
            <div className="-ms-2 mt-0.5">
              <ContractMenu
                locale={locale}
                projectId={project.id}
                contracts={contracts}
                currentId={context.contractId}
                className="max-w-full text-xs text-muted-foreground"
              />
            </div>
          ) : null}
        </div>
      </SidebarGroup>
      <SidebarGroup>
        <SidebarGroupContent>
          <nav aria-label={copy.projectRoute}>
            <SidebarMenu className="gap-0">
              {stages.map((stage, index) => {
                const current = active.stage?.id === stage.id;
                const Icon = STAGE_ICONS[stage.id];
                const last = index === stages.length - 1;
                const stageIsPage = current && !active.page && stage.pages.length === 0;
                return (
                  <SidebarMenuItem key={stage.id} className="relative">
                    {/* The route line: one rule through every stage, a ring on the stage you are in. */}
                    {rail ? null : (
                      <span
                        aria-hidden="true"
                        className={`bg-sidebar-border absolute start-[0.9375rem] w-px ${index === 0 ? "top-4" : "top-0"} ${last ? "h-4" : "bottom-0"}`}
                      />
                    )}
                    <SidebarMenuButton asChild isActive={current} tooltip={stage.title} className="relative h-9">
                      <Link
                        href={stage.url}
                        prefetch={false}
                        aria-current={stageIsPage ? "page" : undefined}
                        onClick={() => setOpenMobile(false)}
                      >
                        {rail ? (
                          <Icon aria-hidden="true" />
                        ) : (
                          <span
                            aria-hidden="true"
                            className="relative z-10 flex size-4 shrink-0 items-center justify-center"
                          >
                            <span
                              className={
                                current
                                  ? "bg-primary ring-primary/25 size-2.5 rounded-full ring-4"
                                  : "border-muted-foreground/60 bg-sidebar size-2 rounded-full border"
                              }
                            />
                          </span>
                        )}
                        <span className={current ? "font-semibold" : ""}>{stage.title}</span>
                        {stage.needsContract ? (
                          <span className="text-muted-foreground ms-auto text-xs font-normal">
                            {copy.chooseContractFirst}
                          </span>
                        ) : null}
                      </Link>
                    </SidebarMenuButton>
                    {current && stage.pages.length > 0 && !rail ? (
                      <SidebarMenuSub className="ms-5 border-none pe-0 pb-1">
                        {stage.pages.map((page) => {
                          const on = isRoutePageActive(page, pathname);
                          const count = counts[page.id];
                          return (
                            <SidebarMenuSubItem key={page.id} className="relative">
                              <SidebarMenuSubButton asChild isActive={on} className="h-8">
                                <Link
                                  href={page.url}
                                  prefetch={false}
                                  aria-current={on ? "page" : undefined}
                                  onClick={() => setOpenMobile(false)}
                                >
                                  <span className="flex-1 truncate">{page.title}</span>
                                  {count !== undefined && count > 0 ? (
                                    <span className="text-muted-foreground text-xs tabular-nums">{count}</span>
                                  ) : null}
                                </Link>
                              </SidebarMenuSubButton>
                            </SidebarMenuSubItem>
                          );
                        })}
                      </SidebarMenuSub>
                    ) : null}
                    {!current && stage.id === "site" && (counts["site-command-center"] ?? 0) > 0 ? (
                      <SidebarMenuBadge>{counts["site-command-center"]}</SidebarMenuBadge>
                    ) : null}
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </nav>
        </SidebarGroupContent>
      </SidebarGroup>
    </>
  );
}

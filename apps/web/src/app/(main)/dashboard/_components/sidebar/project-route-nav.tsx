"use client";

import { useEffect, useMemo, useState } from "react";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { ChevronRight, MessagesSquareIcon, SparklesIcon } from "lucide-react";

import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarSeparator,
  useSidebar,
} from "@/components/ui/sidebar";
import { type DashboardLocale, dashboardMessages, interpolate } from "@/lib/i18n/dashboard-locale";
import type { ProjectReach } from "@/navigation/sidebar/project-reach.mjs";
import {
  activeRouteOf,
  CONTRACT_PAGE_ACCESS_ROUTES,
  isRoutePageActive,
  projectRouteFor,
  teamChatPageFor,
} from "@/navigation/sidebar/project-route";
import { PROJECT_STAGE_ICONS } from "@/navigation/sidebar/project-stage-icons";
import { soleContractOf } from "@/navigation/sidebar/remembered-work-context.mjs";
import { onlyMyStages } from "@/navigation/sidebar/team-stages";
import { tenderIdFromPath, tenderPagesFor } from "@/navigation/sidebar/tender-pages";

import { useAiAssistantAvailable } from "../../projects/[projectId]/assistant/ai-assistant";
import { aiAssistantHref } from "../../projects/[projectId]/project-ask-box";
import { ContractMenu } from "../header/place-bar";
import { useProjectContracts } from "../use-project-contracts";
import { useChooseWorkContext, useWorkContext } from "../work-context";
import { publishProjectRoute } from "./project-route-store";
import { useBoqSheetsAccess } from "./use-boq-sheets-access";
import { useContractAccess, useRefusedContractPages } from "./use-contract-access";
import { useMyTeamStages } from "./use-my-team-stages";
import { useNavCounts } from "./use-nav-counts";
import { useTeamChatAccess } from "./use-team-chat-access";
import { useTenderMenu } from "./use-tender-menu";

/**
 * The chosen project's block in the side menu (owner pick 10 Dec 2026, "one menu"): the project's name, then its
 * stages on one line in lifecycle order; the stage you are in is marked on the line and its pages open under it.
 * It sits between the person's own work (Home, Projects) and the company pages, on every page.
 */
/** Spoken with the Team chat badge (owner request 16 Dec 2026). */
/** Spec 369 part 3: the switch under the stages when some are not part of this person's job. */
const MY_STAGES: Record<DashboardLocale, { all: string; mine: string }> = {
  en: { all: "Show all stages", mine: "Show only my stages" },
  ar: { all: "عرض كل المراحل", mine: "عرض مراحلي فقط" },
};

const TEAM_CHAT_UNREAD: Record<DashboardLocale, string> = {
  en: "Unread team chat messages: {count}",
  ar: "رسائل غير مقروءة في محادثة الفريق: {count}",
};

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
  const context = useWorkContext();
  const choose = useChooseWorkContext();
  const contracts = useProjectContracts(project.id);
  const teamChatState = useTeamChatAccess(context.contractId, /\/contracts\/[^/]+\/chat(\/|$)/.test(pathname));
  const canReadTeamChat = teamChatState.canRead;
  const canOpenStaffTasks = useContractAccess(context.contractId, "staff-tasks");
  const canOpenMaterialRequests = useContractAccess(context.contractId, "material-requests");
  const canOpenPriceRequests = useContractAccess(context.contractId, "price-requests");
  const canOpenDeliveries = useContractAccess(context.contractId, "deliveries");
  // Only the supervising consultant's Resident Engineer reads shared machine papers, so nobody else's menu asks.
  const canOpenMachinePapers = useContractAccess(
    companyTypes.includes("Consultant") ? context.contractId : undefined,
    "shared-equipment-papers",
  );
  // Anyone from the contractor on this contract can say a machine has stopped (spec 376), so all of them get the page.
  const canOpenSiteMachines = useContractAccess(
    companyTypes.includes("Contractor") ? context.contractId : undefined,
    "site-machine-breakdowns",
  );
  const refusedContractPages = useRefusedContractPages(context.contractId, CONTRACT_PAGE_ACCESS_ROUTES);
  const counts = useNavCounts(context.contractId);
  const aiAvailable = useAiAssistantAvailable(project.id);
  const aiActive = pathname === `/dashboard/projects/${project.id}/assistant`;
  const { state, isMobile, setOpenMobile } = useSidebar();
  const rail = state === "collapsed" && !isMobile;

  // A project with one obvious contract opens on it, so its contract, site and payment pages are one click away.
  const sole = contracts ? soleContractOf(contracts) : undefined;
  useEffect(() => {
    if (sole && !context.contractId && context.projectId === project.id)
      choose({ projectId: project.id, contractId: sole });
  }, [sole, context.contractId, context.projectId, project.id, choose]);

  // UX plan step 3 (owner request 11 Dec 2026): on a tender's pages, or for a tender-only role, the Tender stage lists
  // that tender's pages, only those the server lets this person open.
  const tenderId = tenderIdFromPath(pathname) ?? (project.reach.kind === "tender" ? project.reach.tenderId : undefined);
  const tenderPages = useTenderMenu(tenderId);
  const canOpenBoqSheets = useBoqSheetsAccess(
    project.id,
    project.reach.kind !== "tender" && companyTypes.some((type) => type === "Owner" || type === "Client"),
  );
  const stages = useMemo(
    () =>
      projectRouteFor(locale, {
        projectId: project.id,
        contractId: context.contractId,
        companyTypes,
        reach: project.reach,
        hideTeamChat: canReadTeamChat === false,
        showStaffTasks: canOpenStaffTasks === true,
        showMaterialRequests: canOpenMaterialRequests === true,
        showPriceRequests: canOpenPriceRequests === true,
        showDeliveries: canOpenDeliveries === true,
        showMachinePapers: canOpenMachinePapers === true,
        showSiteMachines: canOpenSiteMachines === true,
        refusedContractPages,
        showBoqSheets: canOpenBoqSheets === true,
      })
        .filter((stage) => !(stage.needsContract && contracts !== null && contracts.length === 0))
        .map((stage) =>
          stage.id === "tender" && tenderId && tenderPages.length > 0
            ? { ...stage, pages: tenderPagesFor(locale, tenderId, project.id, tenderPages) }
            : stage,
        ),
    [
      locale,
      project.id,
      project.reach,
      context.contractId,
      companyTypes,
      canReadTeamChat,
      canOpenStaffTasks,
      canOpenMaterialRequests,
      canOpenPriceRequests,
      canOpenDeliveries,
      canOpenMachinePapers,
      canOpenSiteMachines,
      refusedContractPages,
      canOpenBoqSheets,
      contracts,
      tenderId,
      tenderPages,
    ],
  );
  const active = activeRouteOf(stages, pathname);
  // Spec 369 part 3: a person with a job on the company's team sees their own stages; the rest are one press away.
  // A tender role already sees only its tender.
  const team = useMyTeamStages(project.reach.kind !== "tender");
  const myStages = onlyMyStages(stages, team.mine, active.stage?.id);
  const hasOtherStages = myStages.length < stages.length;
  const shownStages = team.showAll ? stages : myStages;
  // Owner request 16 Dec 2026: Team chat has its own line under the stages, not inside Records.
  const teamChat = useMemo(
    () =>
      teamChatPageFor(locale, {
        projectId: project.id,
        contractId: context.contractId,
        companyTypes,
        hideTeamChat: canReadTeamChat === false,
      }),
    [locale, project.id, context.contractId, companyTypes, canReadTeamChat],
  );
  const teamChatActive = teamChat ? isRoutePageActive(teamChat, pathname) : false;
  // The header search lists the same pages as this menu (Team chat with the Records pages).
  const searchable = useMemo(
    () =>
      teamChat
        ? stages.map((stage) => (stage.id === "records" ? { ...stage, pages: [...stage.pages, teamChat] } : stage))
        : stages,
    [stages, teamChat],
  );
  useEffect(() => publishProjectRoute(searchable), [searchable]);
  useEffect(() => () => publishProjectRoute([]), []);
  // Any stage's pages can be opened from the menu, not only the stage you are in (UX plan step 3).
  const [openStages, setOpenStages] = useState<readonly string[]>([]);
  const toggleStage = (id: string) =>
    setOpenStages((current) => (current.includes(id) ? current.filter((value) => value !== id) : [...current, id]));

  return (
    <>
      <SidebarSeparator />
      <SidebarGroup>
        <SidebarGroupLabel className="group-data-[collapsible=icon]:pointer-events-none">
          {copy.projectContext}
        </SidebarGroupLabel>
        <div className="px-2 pb-2 group-data-[collapsible=icon]:hidden">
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
        <SidebarGroupContent>
          <nav aria-label={copy.projectRoute}>
            <SidebarMenu className="gap-0">
              {shownStages.map((stage, index) => {
                const current = active.stage?.id === stage.id;
                const Icon = PROJECT_STAGE_ICONS[stage.id];
                const last = index === shownStages.length - 1;
                const stageIsPage = current && !active.page && stage.pages.length === 0;
                const canUnfold = !current && stage.pages.length > 0 && !rail;
                const showPages = (current || openStages.includes(stage.id)) && stage.pages.length > 0 && !rail;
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
                    {canUnfold ? (
                      <SidebarMenuAction
                        aria-expanded={openStages.includes(stage.id)}
                        aria-label={interpolate(copy.showStagePages, { stage: stage.title })}
                        className="top-2.5"
                        onClick={() => toggleStage(stage.id)}
                      >
                        <ChevronRight
                          aria-hidden="true"
                          className={`transition-transform rtl:rotate-180 ${openStages.includes(stage.id) ? "rotate-90 rtl:rotate-90" : ""}`}
                        />
                      </SidebarMenuAction>
                    ) : null}
                    {showPages ? (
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
                      <SidebarMenuBadge className={canUnfold ? "end-7" : undefined}>
                        {counts["site-command-center"]}
                      </SidebarMenuBadge>
                    ) : null}
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </nav>
          {hasOtherStages && !rail ? (
            <button
              type="button"
              data-testid="nav-my-stages-toggle"
              aria-pressed={team.showAll}
              onClick={team.toggle}
              className="text-muted-foreground hover:text-sidebar-foreground mt-1 rounded-md px-2 py-1.5 text-start text-xs underline-offset-2 hover:underline focus-visible:ring-2 focus-visible:ring-sidebar-ring focus-visible:outline-none"
            >
              {team.showAll ? MY_STAGES[locale].mine : MY_STAGES[locale].all}
            </button>
          ) : null}
          {teamChat || aiAvailable ? (
            <SidebarMenu className="mt-1">
              {teamChat ? (
                <SidebarMenuItem>
                  <SidebarMenuButton asChild isActive={teamChatActive} tooltip={teamChat.title} className="h-9">
                    <Link
                      aria-current={teamChatActive ? "page" : undefined}
                      data-testid="nav-team-chat"
                      href={teamChat.url}
                      onClick={() => setOpenMobile(false)}
                      prefetch={false}
                    >
                      <MessagesSquareIcon aria-hidden="true" />
                      <span className={teamChatActive ? "font-semibold" : ""}>{teamChat.title}</span>
                    </Link>
                  </SidebarMenuButton>
                  {/* Owner request 16 Dec 2026: messages from others this person has not seen yet. */}
                  {teamChatState.unread > 0 ? (
                    <SidebarMenuBadge
                      aria-label={interpolate(TEAM_CHAT_UNREAD[locale], { count: String(teamChatState.unread) })}
                      data-testid="nav-team-chat-unread"
                    >
                      {teamChatState.unread > 99 ? "99+" : teamChatState.unread}
                    </SidebarMenuBadge>
                  ) : null}
                </SidebarMenuItem>
              ) : null}
              {/* Owner request 16 Dec 2026: the AI assistant page, apart from the stage line; only for people who may use it. */}
              {aiAvailable ? (
                <SidebarMenuItem>
                  <SidebarMenuButton asChild isActive={aiActive} tooltip={copy.aiAssistant} className="h-9">
                    <Link
                      aria-current={aiActive ? "page" : undefined}
                      data-testid="nav-ai-assistant"
                      href={aiAssistantHref(project.id, undefined, context.contractId)}
                      onClick={() => setOpenMobile(false)}
                      prefetch={false}
                    >
                      <SparklesIcon aria-hidden="true" />
                      <span className={aiActive ? "font-semibold" : ""}>{copy.aiAssistant}</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ) : null}
            </SidebarMenu>
          ) : null}
        </SidebarGroupContent>
      </SidebarGroup>
    </>
  );
}

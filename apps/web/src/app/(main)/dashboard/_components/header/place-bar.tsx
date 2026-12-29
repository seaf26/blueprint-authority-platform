"use client";

import { useState } from "react";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

import { Check, ChevronDown, ChevronRight, X } from "lucide-react";

import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { type DashboardLocale, dashboardMessages, interpolate } from "@/lib/i18n/dashboard-locale";
import type { ProjectReach } from "@/navigation/sidebar/project-reach.mjs";
import { activeRouteOf, projectRouteFor } from "@/navigation/sidebar/project-route";

import { type PlaceContract, useProjectContracts } from "../use-project-contracts";
import { useClearProject, useWorkContext } from "../work-context";

export type PlaceProject = { id: string; label: string; href: string; reach: ProjectReach };

/**
 * Owner pick 9 Dec 2026: one "where you are" line in the header, Home › Project › Contract › Page. The project and
 * contract parts are the only places to switch them; the page part names the page you are on.
 */
export function PlaceBar({
  locale,
  projects,
  hasMore,
  companyTypes,
}: {
  locale: DashboardLocale;
  projects: readonly PlaceProject[];
  hasMore: boolean;
  companyTypes: readonly string[];
}) {
  const copy = dashboardMessages[locale].nav;
  const pathname = usePathname();
  const context = useWorkContext();
  const project = projects.find(({ id }) => id === context.projectId);
  const contracts = useProjectContracts(project?.id);
  const stages = project
    ? projectRouteFor(locale, {
        projectId: project.id,
        contractId: context.contractId,
        companyTypes,
        reach: project.reach,
        // Only names the page you are on; the menu itself shows the link to site staff alone.
        showStaffTasks: true,
        showMachinePapers: true,
        showSiteMachines: true,
      })
    : [];
  const { stage, page } = activeRouteOf(stages, pathname);
  const here = page?.title ?? (stage && stage.id !== "overview" ? stage.title : undefined);

  return (
    <nav aria-label={copy.placeLabel} className="min-w-0 flex-1">
      <ol className="flex min-w-0 items-center gap-0.5 text-sm">
        <li className="hidden shrink-0 md:flex">
          <Link
            className="text-muted-foreground hover:text-foreground rounded-md px-2 py-1.5 transition-colors"
            href="/dashboard"
            prefetch={false}
            aria-current={pathname === "/dashboard" ? "page" : undefined}
          >
            {copy.home}
          </Link>
        </li>
        <Divider className="hidden md:flex" />
        <li className="flex min-w-0">
          <ProjectMenu locale={locale} projects={projects} hasMore={hasMore} current={project} />
        </li>
        {project && contracts && contracts.length > 0 && project.reach.kind !== "tender" ? (
          <>
            <Divider className="hidden sm:flex" />
            {/* On a phone the project name gets the room; the side menu names the contract. */}
            <li className="hidden min-w-0 sm:flex">
              <ContractMenu
                locale={locale}
                projectId={project.id}
                contracts={contracts}
                currentId={context.contractId}
              />
            </li>
          </>
        ) : null}
        {here ? (
          <>
            <Divider className="hidden lg:flex" />
            <li className="hidden min-w-0 lg:flex">
              <span aria-current="page" className="truncate px-2 py-1.5 font-medium">
                {here}
              </span>
            </li>
          </>
        ) : null}
      </ol>
    </nav>
  );
}

function Divider({ className = "" }: { className?: string }) {
  return (
    <li aria-hidden="true" className={`text-muted-foreground/60 shrink-0 ${className}`}>
      <ChevronRight className="size-3.5 rtl:rotate-180" />
    </li>
  );
}

const trigger =
  "hover:bg-accent focus-visible:ring-ring/50 flex min-h-9 min-w-0 items-center gap-1.5 rounded-md px-2 py-1.5 font-medium outline-none focus-visible:ring-[3px] data-[state=open]:bg-accent";

function ProjectMenu({
  locale,
  projects,
  hasMore,
  current,
}: {
  locale: DashboardLocale;
  projects: readonly PlaceProject[];
  hasMore: boolean;
  current?: PlaceProject;
}) {
  const copy = dashboardMessages[locale].nav;
  const router = useRouter();
  const clearProject = useClearProject();
  const [open, setOpen] = useState(false);
  const go = (href: string) => {
    setOpen(false);
    router.push(href);
  };
  // Owner report 2026-12-10: a project is un-chosen only here, on purpose. Someone with one project always has it.
  const canClear = current !== undefined && (projects.length > 1 || hasMore);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        aria-label={`${copy.projectContext}: ${current?.label ?? copy.chooseProject}`}
        className={`${trigger} max-w-[11rem] min-w-[5.5rem] sm:max-w-[16rem]`}
        data-project-picker=""
      >
        <bdi className={`truncate ${current ? "" : "text-muted-foreground"}`} dir="auto">
          {current?.label ?? copy.chooseProject}
        </bdi>
        <ChevronDown aria-hidden="true" className="text-muted-foreground size-3.5 shrink-0" />
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 p-0">
        <Command>
          {projects.length > 7 ? <CommandInput placeholder={copy.findProject} /> : null}
          <CommandList className="max-h-[min(60vh,24rem)]">
            <CommandEmpty>{copy.noProjectMatch}</CommandEmpty>
            <CommandGroup heading={copy.projectsList}>
              {projects.map((project) => (
                <CommandItem
                  key={project.id}
                  value={`${project.label} ${project.id}`}
                  onSelect={() => go(project.href)}
                >
                  <bdi className="min-w-0 flex-1 truncate" dir="auto">
                    {project.label}
                  </bdi>
                  {project.id === current?.id ? <Check aria-hidden="true" className="size-4 shrink-0" /> : null}
                </CommandItem>
              ))}
            </CommandGroup>
            {hasMore || projects.length === 0 ? (
              <CommandGroup>
                <CommandItem value="__all" onSelect={() => go("/dashboard/projects")}>
                  {copy.viewAllProjects}
                </CommandItem>
              </CommandGroup>
            ) : null}
            {canClear ? (
              <CommandGroup>
                <CommandItem
                  value="__clear"
                  onSelect={() => {
                    clearProject();
                    go("/dashboard");
                  }}
                >
                  <X aria-hidden="true" className="size-4 shrink-0" />
                  {copy.clearProjectChoice}
                </CommandItem>
              </CommandGroup>
            ) : null}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

/** Contracts are named by their place in the project's list, with their state, the same way everywhere. */
export function contractName(locale: DashboardLocale, contracts: readonly PlaceContract[], id: string) {
  const copy = dashboardMessages[locale].nav;
  const index = contracts.findIndex((contract) => contract.id === id);
  const number = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-US").format(index + 1);
  const state = contracts[index]?.state as keyof typeof copy.contractStates | undefined;
  const name = interpolate(copy.contractContext, { number });
  return state && copy.contractStates[state] ? `${name} · ${copy.contractStates[state]}` : name;
}

export function ContractMenu({
  locale,
  projectId,
  contracts,
  currentId,
  className = "max-w-[10rem] sm:max-w-[14rem]",
}: {
  locale: DashboardLocale;
  projectId: string;
  contracts: readonly PlaceContract[];
  currentId?: string;
  className?: string;
}) {
  const copy = dashboardMessages[locale].nav;
  const pathname = usePathname();
  const search = useSearchParams();
  const current = contracts.find(({ id }) => id === currentId);

  // Switching keeps you on the same kind of page: the same contract page, or the same site page.
  const destination = (id: string) => {
    if (currentId) {
      const segment = `/contracts/${encodeURIComponent(currentId)}`;
      if (pathname.includes(segment)) return pathname.replace(segment, `/contracts/${encodeURIComponent(id)}`);
    }
    if (pathname.startsWith("/dashboard/site")) {
      const query = new URLSearchParams(search.toString());
      query.set("contractId", id);
      query.set("projectId", projectId);
      return `${pathname}?${query.toString()}`;
    }
    return `/dashboard/projects/${encodeURIComponent(projectId)}/contracts/${encodeURIComponent(id)}`;
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger aria-label={copy.chooseContract} className={`${trigger} ${className}`}>
        <span className={`truncate ${current ? "" : "text-muted-foreground"}`}>
          {current ? contractName(locale, contracts, current.id) : copy.chooseContractFirst}
        </span>
        <ChevronDown aria-hidden="true" className="text-muted-foreground size-3.5 shrink-0" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-56">
        <DropdownMenuLabel className="text-muted-foreground text-xs font-normal">
          {copy.contractsForProject}
        </DropdownMenuLabel>
        {contracts.map((contract) => (
          <DropdownMenuItem asChild key={contract.id}>
            <Link href={destination(contract.id)} prefetch={false}>
              <span className="min-w-0 flex-1 truncate">{contractName(locale, contracts, contract.id)}</span>
              {contract.id === currentId ? <Check aria-hidden="true" className="size-4 shrink-0" /> : null}
            </Link>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

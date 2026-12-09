"use client";

import Link from "next/link";

import { Check, FolderKanban } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { dashboardMessages } from "@/lib/i18n/dashboard-locale";
import type { PermittedProject } from "@/server/auth/dashboard-data.mjs";

import { useWorkContext } from "../work-context";

export function ProjectContextSwitcher({
  locale,
  projects,
  hasMore,
}: {
  locale: DashboardLocale;
  projects: ReadonlyArray<Pick<PermittedProject, "id" | "label">>;
  hasMore: boolean;
}) {
  const copy = dashboardMessages[locale].nav;
  // The open project, or the one chosen last when this page's address names none.
  const activeProjectId = useWorkContext().projectId ?? null;
  const activeProject = projects.find((project) => project.id === activeProjectId);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          aria-label={`${copy.projectContext}: ${activeProject?.label ?? copy.chooseProject}`}
          className="max-w-56 min-w-0 justify-start gap-2"
          size="sm"
          variant="ghost"
        >
          <FolderKanban aria-hidden="true" className="size-4 shrink-0" />
          <span className="hidden truncate sm:inline" dir="auto">
            {activeProject?.label ?? copy.chooseProject}
          </span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-[min(70vh,28rem)] min-w-64 overflow-y-auto">
        <p className="px-2 py-1.5 text-muted-foreground text-xs">{copy.projectContext}</p>
        {projects.map((project) => (
          <DropdownMenuItem asChild key={project.id}>
            <Link href={`/dashboard/projects/${encodeURIComponent(project.id)}`} prefetch={false}>
              <span className="min-w-0 flex-1 truncate" dir="auto">
                {project.label}
              </span>
              {project.id === activeProjectId ? <Check aria-hidden="true" className="size-4 shrink-0" /> : null}
            </Link>
          </DropdownMenuItem>
        ))}
        {projects.length === 0 ? (
          <DropdownMenuItem asChild>
            <Link href="/dashboard/projects" prefetch={false}>{copy.viewAllProjects}</Link>
          </DropdownMenuItem>
        ) : null}
        {hasMore ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <Link href="/dashboard/projects" prefetch={false}>{copy.viewAllProjects}</Link>
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

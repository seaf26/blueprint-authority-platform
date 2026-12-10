"use client";

import Link from "next/link";

import { useShallow } from "zustand/react/shallow";

import { BrandMark } from "@/components/brand-mark";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";
import { APP_CONFIG } from "@/config/app-config";
import { type DashboardLocale, dashboardMessages } from "@/lib/i18n/dashboard-locale";
import type { ProjectReach } from "@/navigation/sidebar/project-reach.mjs";
import { type NavAccessGrant, sidebarItemsFor } from "@/navigation/sidebar/sidebar-items";
import { usePreferencesStore } from "@/stores/preferences/preferences-provider";

import { useShowingAllWork, useWorkContext } from "../work-context";
import { NavMain } from "./nav-main";
import { NavUser } from "./nav-user";
import { ProjectRouteNav } from "./project-route-nav";

export function AppSidebar({
  user,
  locale,
  companyTypes,
  accessGrants,
  projects,
  ...props
}: React.ComponentProps<typeof Sidebar> & {
  locale: DashboardLocale;
  companyTypes: readonly string[];
  accessGrants: readonly NavAccessGrant[];
  projects: ReadonlyArray<{ id: string; label: string; reach: ProjectReach }>;
  user: { name: string; detail: string };
}) {
  const { sidebarVariant, sidebarCollapsible, isSynced } = usePreferencesStore(
    useShallow((s) => ({
      sidebarVariant: s.values.sidebar_variant,
      sidebarCollapsible: s.values.sidebar_collapsible,
      isSynced: s.isSynced,
    })),
  );

  const variant = isSynced ? sidebarVariant : props.variant;
  const collapsible = isSynced ? sidebarCollapsible : props.collapsible;
  // The open project, or the one chosen last when this page's address names none.
  const context = useWorkContext();
  const showingAllWork = useShowingAllWork();
  const chosen = context.projectId ? projects.find(({ id }) => id === context.projectId) : undefined;
  // Owner pick 9 Dec 2026: inside a project the sidebar is that project's stages; outside, the person's own work.
  // "All my work" shows the person's own work while the project stays chosen (owner report 2026-12-10).
  const project = showingAllWork ? undefined : chosen;
  const items = project ? [] : sidebarItemsFor(locale, companyTypes, accessGrants, context);

  return (
    <Sidebar {...props} side={locale === "ar" ? "right" : "left"} variant={variant} collapsible={collapsible}>
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton asChild>
              <Link prefetch={false} href="/dashboard">
                <BrandMark className="size-5!" />
                <span className="text-base font-semibold">{APP_CONFIG.name}</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        {project ? (
          <ProjectRouteNav locale={locale} companyTypes={companyTypes} project={project} />
        ) : (
          <NavMain items={items} />
        )}
      </SidebarContent>
      <SidebarFooter>
        <NavUser user={{ ...user, accountSettingsLabel: dashboardMessages[locale].nav.accountSettings }} />
      </SidebarFooter>
    </Sidebar>
  );
}

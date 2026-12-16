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

import { LogoutButton } from "../../account/_components/logout-button";
import { useWorkContext } from "../work-context";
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
  const project = context.projectId ? projects.find(({ id }) => id === context.projectId) : undefined;
  // Owner pick 10 Dec 2026 ("Yes, one menu"): the same menu on every page. The person's own work on top (Home,
  // Projects, their tender lists), then the chosen project's stages under its name, then the company pages.
  // The first group needs no heading: Home and Projects are never folded away.
  const items = sidebarItemsFor(locale, companyTypes, accessGrants, context).map((group, index) =>
    index === 0 ? { ...group, label: undefined } : group,
  );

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
        <NavMain
          items={items}
          project={
            project ? <ProjectRouteNav locale={locale} companyTypes={companyTypes} project={project} /> : undefined
          }
        />
      </SidebarContent>
      <SidebarFooter>
        <NavUser user={{ ...user, accountSettingsLabel: dashboardMessages[locale].nav.accountSettings }} />
        {/* Owner request 16 Dec 2026: Sign out sits in the side menu, under Account settings, not in the top bar. */}
        <LogoutButton
          sidebar
          label={dashboardMessages[locale].accountSettings.signOut}
          pendingLabel={dashboardMessages[locale].accountSettings.signingOut}
          errorLabel={dashboardMessages[locale].accountSettings.signOutError}
          missingCsrfLabel={dashboardMessages[locale].accountSettings.signOutMissingCsrf}
        />
      </SidebarFooter>
    </Sidebar>
  );
}

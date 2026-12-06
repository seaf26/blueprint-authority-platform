"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";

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
import { type DashboardLocale, dashboardMessages, interpolate } from "@/lib/i18n/dashboard-locale";
import { type NavAccessGrant, navWorkContextFromPath, sidebarItemsFor } from "@/navigation/sidebar/sidebar-items";
import { usePreferencesStore } from "@/stores/preferences/preferences-provider";

import { NavMain } from "./nav-main";
import { NavUser } from "./nav-user";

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
  projects: ReadonlyArray<{ id: string; label: string }>;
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
  const context = navWorkContextFromPath(usePathname(), useSearchParams());
  const items = sidebarItemsFor(locale, companyTypes, accessGrants, context);

  return (
    <Sidebar {...props} side={locale === "ar" ? "right" : "left"} variant={variant} collapsible={collapsible}>
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton asChild>
              <Link prefetch={false} href="/dashboard/projects">
                <BrandMark className="size-5!" />
                <span className="text-base font-semibold">{APP_CONFIG.name}</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
        <ActiveHierarchy locale={locale} context={context} projects={projects} />
      </SidebarHeader>
      <SidebarContent>
        <NavMain items={items} />
      </SidebarContent>
      <SidebarFooter>
        <NavUser user={{ ...user, accountSettingsLabel: dashboardMessages[locale].nav.accountSettings }} />
      </SidebarFooter>
    </Sidebar>
  );
}

/** Shows which project and contract the Workflow links are pointing at, like Stitch's scope chain. */
function ActiveHierarchy({
  locale,
  context,
  projects,
}: {
  locale: DashboardLocale;
  context: ReturnType<typeof navWorkContextFromPath>;
  projects: ReadonlyArray<{ id: string; label: string }>;
}) {
  const copy = dashboardMessages[locale].nav;
  const project = context.projectId ? projects.find(({ id }) => id === context.projectId) : undefined;

  return (
    <div className="mx-2 rounded-md border px-3 py-2 text-xs group-data-[collapsible=icon]:hidden">
      <p className="text-muted-foreground font-medium uppercase tracking-wide">{copy.activeHierarchy}</p>
      {context.projectId ? (
        <ul className="mt-1 space-y-0.5">
          <li className="truncate font-medium">
            <Link className="hover:underline" href={`/dashboard/projects/${encodeURIComponent(context.projectId)}`} prefetch={false}>
              <bdi dir="auto">{project?.label ?? copy.projectContext}</bdi>
            </Link>
          </li>
          {context.contractId ? (
            <li className="text-muted-foreground truncate">
              {interpolate(copy.contractShort, { ref: context.contractId.slice(0, 8) })}
            </li>
          ) : null}
        </ul>
      ) : (
        <>
          <p className="mt-1 font-medium">{copy.noProjectSelected}</p>
          <p className="text-muted-foreground mt-0.5 leading-snug">{copy.openProjectHint}</p>
        </>
      )}
    </div>
  );
}

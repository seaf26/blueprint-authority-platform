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
import { type NavAccessGrant, sidebarItemsFor } from "@/navigation/sidebar/sidebar-items";
import { usePreferencesStore } from "@/stores/preferences/preferences-provider";

import { NavMain } from "./nav-main";
import { NavUser } from "./nav-user";

export function AppSidebar({
  user,
  locale,
  companyTypes,
  accessGrants,
  ...props
}: React.ComponentProps<typeof Sidebar> & {
  locale: DashboardLocale;
  companyTypes: readonly string[];
  accessGrants: readonly NavAccessGrant[];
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
  const items = sidebarItemsFor(locale, companyTypes, accessGrants);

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

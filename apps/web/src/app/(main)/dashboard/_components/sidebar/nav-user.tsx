"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { Settings2 } from "lucide-react";

import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem } from "@/components/ui/sidebar";
import { getInitials } from "@/lib/utils";

export function NavUser({
  user,
}: {
  readonly user: {
    readonly name: string;
    readonly detail: string;
    readonly accountSettingsLabel: string;
  };
}) {
  const pathname = usePathname();

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <SidebarMenuButton
          asChild
          size="lg"
          className="h-auto min-h-12 justify-start py-2 group-data-[collapsible=icon]:min-h-0"
          isActive={pathname === "/dashboard/account"}
        >
          <Link aria-label={`${user.accountSettingsLabel}: ${user.name}`} href="/dashboard/account" prefetch={false}>
            <Avatar className="h-8 w-8 shrink-0 rounded-lg grayscale">
              <AvatarFallback className="rounded-lg">{getInitials(user.name)}</AvatarFallback>
            </Avatar>
            <span className="grid min-w-0 flex-1 text-start text-sm leading-tight group-data-[collapsible=icon]:hidden">
              <span className="truncate font-medium">{user.name}</span>
              <span className="text-muted-foreground truncate text-xs">{user.detail}</span>
              <span className="text-muted-foreground inline-flex items-center gap-1 pt-1 text-xs">
                <Settings2 aria-hidden="true" className="size-3" />
                {user.accountSettingsLabel}
              </span>
            </span>
          </Link>
        </SidebarMenuButton>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}

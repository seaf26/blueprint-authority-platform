"use client";

import * as React from "react";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { cn } from "cn";
import { ChevronRight } from "lucide-react";

import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarSeparator,
  useSidebar,
} from "@/components/ui/sidebar";
import { isDashboardNavRouteActive, isPathWithinHref } from "@/navigation/sidebar/path-match.mjs";
import type {
  NavBadge,
  NavGroup,
  NavMainItem,
  NavMainLinkItem,
  NavMainParentItem,
} from "@/navigation/sidebar/sidebar-items";
import { TENDER_HINT_URL, useTenderHint } from "@/navigation/sidebar/tender-hint";

import { useViewerAccountId } from "../viewer-access";
import { useWorkContext } from "../work-context";
import { type NavCounts, useNavCounts } from "./use-nav-counts";

interface NavMainProps {
  readonly items: readonly NavGroup[];
  /** The chosen project's stages: drawn after the first group (the person's own work), above the company pages. */
  readonly project?: React.ReactNode;
}
interface NavItemProps {
  readonly item: NavMainItem;
  readonly isItemActive: (item: NavMainItem) => boolean;
  readonly isSubItemActive: (url: string) => boolean;
  readonly isSubmenuOpen: (item: NavMainParentItem) => boolean;
}

interface NavLinkItemProps {
  readonly item: NavMainLinkItem;
  readonly isActive: boolean;
  readonly showIconFallback: boolean;
}

interface NavLinkIconProps {
  readonly item: NavMainLinkItem;
  readonly showFallback: boolean;
}

interface NavDropdownItemProps {
  readonly item: NavMainParentItem;
  readonly isActive: boolean;
  readonly isSubItemActive: (url: string) => boolean;
}

interface NavCollapsibleItemProps {
  readonly item: NavMainParentItem;
  readonly isActive: boolean;
  readonly defaultOpen: boolean;
  readonly isSubItemActive: (url: string) => boolean;
}

function CollapsedIconFallback({ title }: { title: string }) {
  return (
    <span className="flex size-4 shrink-0 items-center justify-center rounded-xs text-[10px] font-medium outline">
      {title.slice(0, 1)}
    </span>
  );
}

function hasSubItems(item: NavMainItem): item is NavMainParentItem {
  return Boolean(item.subItems?.length);
}

const NavCountsContext = React.createContext<NavCounts>({});
/** Spec 362: true while an invited contractor has not yet opened a tender page (Browse Tenders is highlighted). */
const TenderHintContext = React.createContext(false);

/** A small pulsing dot that draws the eye to the highlighted link. */
function HintDot() {
  return (
    <span aria-hidden="true" className="relative ms-auto flex size-2 shrink-0">
      <span className="bg-primary absolute inline-flex size-full animate-ping rounded-full opacity-60" />
      <span className="bg-primary relative inline-flex size-2 rounded-full" />
    </span>
  );
}

export function NavMain({ items, project }: NavMainProps) {
  const path = usePathname();
  const counts = useNavCounts(useWorkContext().contractId);
  const tenderHint = useTenderHint(useViewerAccountId(), path);

  const isItemActive = (item: NavMainItem) => {
    if (hasSubItems(item)) {
      return item.subItems.some((sub) => isPathWithinHref(path, sub.url));
    }

    // Disabled workflow entries point at the Overview until a project is open; they are never the current page.
    if (item.disabled) return false;
    // A project page whose project is not in the menu (it is not in this person's list) still marks Projects.
    if (item.id === "projects-list" && !project && isPathWithinHref(path, "/dashboard/projects")) return true;
    // One store's own page is still Site stores (spec 366).
    if (item.id === "stock") return isPathWithinHref(path, item.url);
    return path === item.url || isDashboardNavRouteActive(item.id, path);
  };

  const isSubItemActive = (url: string) => {
    return isPathWithinHref(path, url);
  };

  const isSubmenuOpen = (item: NavMainParentItem) => {
    // UX plan step 3 (owner request 11 Dec 2026): the Tenders lists start open, so they are never hidden one fold deep.
    // Owner request 18 Dec 2026: the Library starts open too, so its pages are seen without a click.
    if (item.id === "tender" || item.id === "library") return true;
    return item.subItems.some((sub) => isPathWithinHref(path, sub.url));
  };

  const [closedIds, setClosedIds] = React.useState<readonly string[]>([]);
  React.useEffect(() => {
    try {
      const saved: unknown = JSON.parse(window.localStorage.getItem(CLOSED_GROUPS_KEY) ?? "[]");
      if (Array.isArray(saved)) setClosedIds(saved.filter((id): id is string => typeof id === "string"));
    } catch {
      // A blocked or damaged saved list only means every group starts open.
    }
  }, []);
  const toggleGroup = (id: string) => {
    setClosedIds((current) => {
      const next = current.includes(id) ? current.filter((value) => value !== id) : [...current, id];
      try {
        window.localStorage.setItem(CLOSED_GROUPS_KEY, JSON.stringify(next));
      } catch {
        // The choice still applies for this visit.
      }
      return next;
    });
  };

  return (
    <NavCountsContext.Provider value={counts}>
      <TenderHintContext.Provider value={tenderHint}>
        {items.map((group, index) => (
          <React.Fragment key={group.id}>
            {index > 0 ? <SidebarSeparator /> : null}
            <NavGroupSection
              group={group}
              closed={closedIds.includes(String(group.id))}
              onToggle={() => toggleGroup(String(group.id))}
              holdsActivePage={group.items.some(
                (item) =>
                  isItemActive(item) ||
                  (tenderHint && hasSubItems(item) && item.subItems.some((sub) => sub.url === TENDER_HINT_URL)),
              )}
              renderItem={(item) => (
                <NavItem
                  key={item.id}
                  item={item}
                  isItemActive={isItemActive}
                  isSubItemActive={isSubItemActive}
                  isSubmenuOpen={isSubmenuOpen}
                />
              )}
            />
            {index === 0 ? project : null}
          </React.Fragment>
        ))}
      </TenderHintContext.Provider>
    </NavCountsContext.Provider>
  );
}

const CLOSED_GROUPS_KEY = "ba_nav_closed_groups";

interface NavGroupSectionProps {
  readonly group: NavGroup;
  readonly closed: boolean;
  readonly onToggle: () => void;
  /** A group that holds the current page stays open, so the page is never hidden. */
  readonly holdsActivePage: boolean;
  readonly renderItem: (item: NavMainItem) => React.ReactNode;
}

function NavGroupSection({ group, closed, onToggle, holdsActivePage, renderItem }: NavGroupSectionProps) {
  const { state, isMobile } = useSidebar();
  const isIconRail = state === "collapsed" && !isMobile;
  // A group of one entry has nothing to fold; the icon rail always shows every entry.
  const foldable = Boolean(group.label) && group.items.length > 1 && !isIconRail;
  const open = !foldable || !closed || holdsActivePage;
  const menu = (
    <SidebarGroupContent>
      <SidebarMenu>{group.items.map(renderItem)}</SidebarMenu>
    </SidebarGroupContent>
  );

  return (
    <SidebarGroup>
      {group.label ? (
        foldable ? (
          <SidebarGroupLabel asChild>
            <button
              aria-expanded={open}
              className="hover:text-sidebar-foreground w-full cursor-pointer justify-between"
              onClick={onToggle}
              type="button"
            >
              <span>{group.label}</span>
              <ChevronRight
                aria-hidden="true"
                className={`size-3.5 transition-transform rtl:rotate-180 ${open ? "rotate-90 rtl:rotate-90" : ""}`}
              />
            </button>
          </SidebarGroupLabel>
        ) : (
          <SidebarGroupLabel className="group-data-[collapsible=icon]:pointer-events-none">
            {group.label}
          </SidebarGroupLabel>
        )
      ) : null}
      {open ? menu : null}
    </SidebarGroup>
  );
}

function NavItem({ item, isItemActive, isSubItemActive, isSubmenuOpen }: NavItemProps) {
  const { state, isMobile } = useSidebar();
  const isCollapsedDesktop = state === "collapsed" && !isMobile;

  if (!hasSubItems(item)) {
    return <NavLinkItem item={item} isActive={isItemActive(item)} showIconFallback={isCollapsedDesktop} />;
  }

  if (isCollapsedDesktop) {
    return <NavDropdownItem item={item} isActive={isItemActive(item)} isSubItemActive={isSubItemActive} />;
  }

  return (
    <NavCollapsibleItem
      item={item}
      isActive={isItemActive(item)}
      defaultOpen={isSubmenuOpen(item)}
      isSubItemActive={isSubItemActive}
    />
  );
}

function NavLinkItem({ item, isActive, showIconFallback }: NavLinkItemProps) {
  const count = React.useContext(NavCountsContext)[item.id];
  return (
    <SidebarMenuItem>
      <SidebarMenuButton asChild aria-disabled={item.disabled} tooltip={item.title} isActive={isActive}>
        <Link
          prefetch={false}
          href={item.url}
          target={item.newTab ? "_blank" : undefined}
          rel={item.newTab ? "noreferrer" : undefined}
          aria-current={isActive ? "page" : undefined}
          className="relative"
        >
          {isActive ? (
            <span aria-hidden="true" className="bg-primary absolute inset-y-1.5 start-0 w-0.5 rounded-full" />
          ) : null}
          <NavLinkIcon item={item} showFallback={showIconFallback} />
          <span className="flex-1">{item.title}</span>
        </Link>
      </SidebarMenuButton>
      <NavItemBadge badge={item.badge} />
      {count !== undefined && count > 0 && !item.disabled ? <SidebarMenuBadge>{count}</SidebarMenuBadge> : null}
    </SidebarMenuItem>
  );
}

function NavLinkIcon({ item, showFallback }: NavLinkIconProps) {
  const Icon = item.icon;

  if (Icon) {
    return <Icon />;
  }

  if (showFallback) {
    return <CollapsedIconFallback title={item.title} />;
  }

  return null;
}

function NavDropdownItem({ item, isActive, isSubItemActive }: NavDropdownItemProps) {
  const Icon = item.icon;
  const hinted = React.useContext(TenderHintContext) && item.subItems.some((sub) => sub.url === TENDER_HINT_URL);

  return (
    <SidebarMenuItem>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <SidebarMenuButton
            tooltip={item.title}
            isActive={isActive}
            disabled={item.disabled}
            className={cn(hinted && "ring-primary relative ring-2")}
          >
            {Icon ? <Icon /> : <CollapsedIconFallback title={item.title} />}
            <span>{item.title}</span>
          </SidebarMenuButton>
        </DropdownMenuTrigger>

        <DropdownMenuContent side="right" align="start" sideOffset={12} className="w-48">
          <DropdownMenuGroup>
            {item.subItems.map((subItem) => {
              const SubIcon = subItem.icon;

              return (
                <DropdownMenuItem key={subItem.id} asChild disabled={subItem.disabled}>
                  <Link
                    prefetch={false}
                    href={subItem.url}
                    target={subItem.newTab ? "_blank" : undefined}
                    rel={subItem.newTab ? "noreferrer" : undefined}
                    aria-current={isSubItemActive(subItem.url) ? "page" : undefined}
                    className="flex items-center gap-2"
                  >
                    {SubIcon && <SubIcon />}
                    <span>{subItem.title}</span>
                    {hinted && subItem.url === TENDER_HINT_URL ? <HintDot /> : null}
                  </Link>
                </DropdownMenuItem>
              );
            })}
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </SidebarMenuItem>
  );
}

function NavCollapsibleItem({ item, isActive, defaultOpen, isSubItemActive }: NavCollapsibleItemProps) {
  const Icon = item.icon;
  const [open, setOpen] = React.useState(defaultOpen);
  const hint = React.useContext(TenderHintContext);

  React.useEffect(() => {
    setOpen(defaultOpen);
  }, [defaultOpen]);

  return (
    <Collapsible asChild open={open} onOpenChange={setOpen} className="group/collapsible">
      <SidebarMenuItem>
        <CollapsibleTrigger asChild>
          <SidebarMenuButton tooltip={item.title} isActive={isActive} disabled={item.disabled}>
            {Icon && <Icon />}
            <span>{item.title}</span>
            <ChevronRight className="ms-auto transition-transform duration-200 rtl:-scale-x-100 group-data-[state=open]/collapsible:rotate-90" />
          </SidebarMenuButton>
        </CollapsibleTrigger>
        <NavItemBadge badge={item.badge} />

        <CollapsibleContent>
          <SidebarMenuSub>
            {item.subItems.map((subItem) => {
              const SubIcon = subItem.icon;
              const hinted = hint && subItem.url === TENDER_HINT_URL;

              return (
                <SidebarMenuSubItem key={subItem.id}>
                  <SidebarMenuSubButton
                    asChild
                    aria-disabled={subItem.disabled}
                    isActive={isSubItemActive(subItem.url)}
                    className={cn(hinted && "bg-primary/10 ring-primary font-medium ring-2")}
                  >
                    <Link
                      prefetch={false}
                      href={subItem.url}
                      target={subItem.newTab ? "_blank" : undefined}
                      rel={subItem.newTab ? "noreferrer" : undefined}
                      aria-current={isSubItemActive(subItem.url) ? "page" : undefined}
                    >
                      {SubIcon && <SubIcon />}
                      <span>{subItem.title}</span>
                      {hinted ? <HintDot /> : null}
                    </Link>
                  </SidebarMenuSubButton>
                </SidebarMenuSubItem>
              );
            })}
          </SidebarMenuSub>
        </CollapsibleContent>
      </SidebarMenuItem>
    </Collapsible>
  );
}

function NavItemBadge({ badge }: { badge?: NavBadge }) {
  if (!badge) {
    return null;
  }

  return (
    <SidebarMenuBadge
      className={cn(
        "rounded-sm border capitalize",
        badge === "new" &&
          "border-success text-success peer-hover/menu-button:text-success peer-data-active/menu-button:text-success",
        badge === "soon" && "border-muted-foreground text-muted-foreground",
      )}
    >
      {badge}
    </SidebarMenuBadge>
  );
}

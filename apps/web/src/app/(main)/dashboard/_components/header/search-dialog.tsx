"use client";

import * as React from "react";

import { usePathname, useRouter } from "next/navigation";

import { Search } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { dashboardMessages, interpolate } from "@/lib/i18n/dashboard-locale";
import type { ProjectRouteStage } from "@/navigation/sidebar/project-route";
import type { NavAccessGrant, NavMainItem } from "@/navigation/sidebar/sidebar-items";
import { sidebarItemsFor } from "@/navigation/sidebar/sidebar-items";

import {
  normaliseSearch,
  projectIdFromPath,
  projectSearchHref,
} from "../../projects/[projectId]/search/project-search.mjs";
import { useProjectRoute } from "../sidebar/project-route-store";

type SearchItem = {
  id: string;
  group: string;
  label: string;
  url: string;
  icon?: NavMainItem["icon"];
  disabled?: boolean;
  newTab?: boolean;
  /** Other words that find this entry, such as the same action in the other language. */
  keywords?: string[];
};

type ActionId = keyof (typeof dashboardMessages)["en"]["search"]["actions"];

/**
 * UX plan step 3 (owner request 11 Dec 2026): search also finds the things people come to do. Each action opens the
 * page where it is done, and shows only when the menu holds that page, so it never offers what the person cannot open.
 * An action naming several pages needs all of them.
 */
// `needs`: the action changes something, so it shows only to people holding one of these permissions (owner gap
// 11 Dec 2026: treasury was offered "edit the bill of quantities" and "appoint contract staff").
const ACTIONS: ReadonlyArray<{ id: ActionId; pages: readonly string[]; needs?: readonly string[] }> = [
  { id: "siteForm", pages: ["site-forms"] },
  { id: "siteReport", pages: ["site-report"] },
  { id: "siteTasks", pages: ["site-staff-tasks"] },
  { id: "siteRisk", pages: ["site-risks"] },
  { id: "siteItp", pages: ["site-itp"] },
  { id: "siteChange", pages: ["site-changes"] },
  { id: "siteConcrete", pages: ["site-concrete"] },
  { id: "payment", pages: ["stage:payments"] },
  { id: "programme", pages: ["contract-programme"], needs: ["contract.programme.submit", "contract.programme.review"] },
  { id: "boq", pages: ["contract-draft"], needs: ["contract.draft.manage", "contract.draft.create"] },
  { id: "handover", pages: ["contract-handover"], needs: ["contract.handover.create", "contract.handover.sign"] },
  { id: "appointments", pages: ["contract-appointments"], needs: ["contract.execution-appointment.manage"] },
  {
    id: "completion",
    pages: ["contract-completion"],
    needs: ["contract.completion.issue", "contract.completion.countersign", "contract.completion.configure"],
  },
  { id: "drawings", pages: ["stage:design"] },
  { id: "teamChat", pages: ["team-chat"] },
  { id: "documents", pages: ["project-documents"] },
  { id: "activity", pages: ["activity-log"] },
  // A bid and the letter of award are the bidder's; their own prequalification page marks the bidder.
  { id: "bid", pages: ["tender-documents", "tender-prequalification"] },
  { id: "letter", pages: ["tender-letterOfAward", "tender-prequalification"] },
  { id: "tenderQuestion", pages: ["tender-documents"] },
  { id: "score", pages: ["tender-technical"] },
  { id: "award", pages: ["tender-openingSession"] },
];

// Site records are written by the site team (consultant and contractor); owner staff read them. Owner gap 11 Dec 2026.
const SITE_TEAM = ["Consultant", "Contractor"];

function getProjectItems(
  locale: DashboardLocale,
  stages: readonly ProjectRouteStage[],
  companyTypes: readonly string[],
  accessGrants: readonly NavAccessGrant[],
): { pages: SearchItem[]; actions: SearchItem[] } {
  const copy = dashboardMessages[locale].search;
  const urls = new Map<string, string>();
  const pages: SearchItem[] = [];
  for (const stage of stages) {
    if (stage.needsContract) continue;
    urls.set(`stage:${stage.id}`, stage.url);
    if (stage.pages.length === 0) {
      pages.push({ id: `stage-${stage.id}`, group: copy.pagesGroup, label: stage.title, url: stage.url });
    }
    for (const page of stage.pages) {
      urls.set(page.id, page.url);
      pages.push({ id: page.id, group: copy.pagesGroup, label: `${stage.title} · ${page.title}`, url: page.url });
    }
  }
  const siteTeam = companyTypes.some((type) => SITE_TEAM.includes(type));
  const actions = ACTIONS.flatMap((action) => {
    if (action.id.startsWith("site") && !siteTeam) return [];
    // With no grants listed we cannot tell, so the action stays; the page itself still checks.
    const held = accessGrants.flatMap((grant) => grant.permissionIds);
    if (action.needs && held.length > 0 && !action.needs.some((permission) => held.includes(permission))) return [];
    const url = urls.get(action.pages[0] ?? "");
    if (!url || !action.pages.every((page) => urls.has(page))) return [];
    return [
      {
        id: `action-${action.id}`,
        group: copy.actionsGroup,
        label: copy.actions[action.id],
        url,
        keywords: [dashboardMessages.en.search.actions[action.id], dashboardMessages.ar.search.actions[action.id]],
      },
    ];
  });
  return { pages, actions };
}

function getSearchItems(
  locale: DashboardLocale,
  companyTypes: readonly string[],
  accessGrants: readonly NavAccessGrant[],
): SearchItem[] {
  const items = sidebarItemsFor(locale, companyTypes, accessGrants);
  const groupLabels = new Set(items.flatMap((group) => (group.label ? [group.label] : [])));
  return items.flatMap((group) =>
    group.items.flatMap((item) => {
      if (item.subItems) {
        return item.subItems.map((sub) => ({
          id: sub.id,
          group: groupLabels.has(item.title) ? (group.label ?? "Other") : item.title,
          label: sub.title,
          url: sub.url,
          icon: item.icon,
          disabled: sub.disabled,
          newTab: sub.newTab,
        }));
      }
      return [
        {
          id: item.id,
          group: group.label ?? "Other",
          label: item.title,
          url: item.url,
          icon: item.icon,
          disabled: item.disabled,
          newTab: item.newTab,
        },
      ];
    }),
  );
}

function getAvailableItems(items: SearchItem[]) {
  return items.filter((item) => !item.disabled && !item.url.includes("coming-soon"));
}

function groupBy(items: SearchItem[]) {
  const groups = [...new Set(items.map((item) => item.group))];
  return groups.map((group) => ({
    group,
    items: items.filter((item) => item.group === group),
  }));
}

export function SearchDialog({
  locale,
  companyTypes,
  accessGrants,
}: {
  locale: DashboardLocale;
  companyTypes: readonly string[];
  accessGrants: readonly NavAccessGrant[];
}) {
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const router = useRouter();
  const pathname = usePathname();
  const copy = dashboardMessages[locale].search;
  // On a project's pages, typed words can also search that project's drawings, comments and transmittals.
  const projectId = projectIdFromPath(pathname);
  const projectQuery = projectId ? normaliseSearch(query) : null;
  const searchItems = React.useMemo(
    () => getSearchItems(locale, companyTypes, accessGrants),
    [locale, companyTypes, accessGrants],
  );
  const stages = useProjectRoute();
  const projectItems = React.useMemo(
    () => getProjectItems(locale, stages, companyTypes, accessGrants),
    [locale, stages, companyTypes, accessGrants],
  );
  const recommendations = React.useMemo(() => getAvailableItems(searchItems), [searchItems]);

  React.useEffect(() => {
    const down = (e: KeyboardEvent) => {
      // Ctrl+K is the usual search key; Ctrl+J stays for people who learned it.
      if ((e.key === "j" || e.key === "k") && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen((prev) => !prev);
      }
    };
    document.addEventListener("keydown", down);
    return () => document.removeEventListener("keydown", down);
  }, []);

  const handleOpenChange = (value: boolean) => {
    setOpen(value);
    if (!value) setQuery("");
  };

  const handleSelect = (item: SearchItem) => {
    if (item.disabled) return;
    handleOpenChange(false);
    if (item.newTab) {
      window.open(item.url, "_blank", "noopener,noreferrer");
    } else {
      router.push(item.url);
    }
  };

  const renderGroups = (items: SearchItem[]) =>
    groupBy(items).map(({ group, items: groupItems }, index) => (
      <React.Fragment key={group}>
        {index > 0 && <CommandSeparator />}
        <CommandGroup heading={group}>
          {groupItems.map((item) => (
            <CommandItem
              disabled={item.disabled}
              key={`${group}-${item.id}`}
              value={`${item.group} ${item.label} ${item.id}`}
              keywords={item.keywords}
              onSelect={() => handleSelect(item)}
            >
              <span className="flex min-w-0 items-center gap-2">
                {item.icon && <item.icon />}
                <span className="truncate">{item.label}</span>
              </span>
            </CommandItem>
          ))}
        </CommandGroup>
      </React.Fragment>
    ));

  return (
    <>
      <Button
        aria-label={copy.label}
        onClick={() => handleOpenChange(true)}
        variant="link"
        className="px-0! font-normal text-muted-foreground hover:no-underline"
      >
        <Search data-icon="inline-start" />
        <span className="hidden sm:inline">{copy.label}</span>
        <kbd className="hidden h-5 select-none items-center gap-1 rounded border bg-muted px-1.5 font-medium text-[10px] sm:inline-flex">
          <span className="text-xs">⌘</span>K
        </kbd>
      </Button>
      <CommandDialog
        description={copy.commandDescription}
        open={open}
        onOpenChange={handleOpenChange}
        title={copy.commandTitle}
      >
        <Command>
          <CommandInput placeholder={copy.placeholder} value={query} onValueChange={setQuery} />
          <CommandList>
            {projectId && projectQuery ? null : <CommandEmpty>{copy.empty}</CommandEmpty>}
            {projectId && projectQuery ? (
              <>
                <CommandGroup forceMount heading={copy.projectGroup}>
                  <CommandItem
                    forceMount
                    value={`project-search ${projectQuery}`}
                    onSelect={() => {
                      handleOpenChange(false);
                      router.push(projectSearchHref(projectId, projectQuery));
                    }}
                  >
                    <Search />
                    <span className="truncate">{interpolate(copy.projectAction, { query: projectQuery })}</span>
                  </CommandItem>
                </CommandGroup>
                <CommandSeparator />
              </>
            ) : null}
            {renderGroups([...projectItems.actions, ...projectItems.pages, ...(query ? searchItems : recommendations)])}
          </CommandList>
        </Command>
      </CommandDialog>
    </>
  );
}

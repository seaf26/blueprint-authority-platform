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
import type { NavAccessGrant, NavMainItem } from "@/navigation/sidebar/sidebar-items";
import { sidebarItemsFor } from "@/navigation/sidebar/sidebar-items";

import {
  normaliseSearch,
  projectIdFromPath,
  projectSearchHref,
} from "../../projects/[projectId]/search/project-search.mjs";

type SearchItem = {
  id: string;
  group: string;
  label: string;
  url: string;
  icon?: NavMainItem["icon"];
  disabled?: boolean;
  newTab?: boolean;
};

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

export function SearchDialog({ locale, companyTypes, accessGrants }: {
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
  const recommendations = React.useMemo(() => getAvailableItems(searchItems), [searchItems]);

  React.useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === "j" && (e.metaKey || e.ctrlKey)) {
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
              value={`${item.group} ${item.label}`}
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
          <span className="text-xs">⌘</span>J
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
            {query ? renderGroups(searchItems) : renderGroups(recommendations)}
          </CommandList>
        </Command>
      </CommandDialog>
    </>
  );
}

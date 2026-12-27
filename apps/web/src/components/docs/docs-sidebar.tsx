"use client";

import { useState } from "react";

import Link from "next/link";

import { ChevronDown, Search } from "lucide-react";

type Group = { name: string; pages: { slug: string; title: string; text: string }[] };

export function DocsSidebar({
  groups,
  current,
  basePath,
  labels,
}: {
  groups: Group[];
  current: string;
  basePath: string;
  labels: { search: string; noResults: string; menu: string };
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const wanted = query.trim().toLowerCase();
  const shown = wanted
    ? groups
        .map((group) => ({ ...group, pages: group.pages.filter((page) => page.text.includes(wanted)) }))
        .filter((group) => group.pages.length > 0)
    : groups;

  return (
    <div className="flex flex-col gap-4">
      <button
        aria-expanded={open}
        className="flex min-h-11 items-center justify-between rounded-md border px-3 text-sm lg:hidden"
        onClick={() => setOpen(!open)}
        type="button"
      >
        {labels.menu}
        <ChevronDown aria-hidden="true" className={`size-4 ${open ? "rotate-180" : ""}`} />
      </button>
      <div className={`flex-col gap-4 lg:flex ${open ? "flex" : "hidden"}`}>
        <label className="focus-within:ring-ring flex min-h-10 items-center gap-2 rounded-md border px-3 focus-within:ring-2">
          <Search aria-hidden="true" className="text-muted-foreground size-4 shrink-0" />
          <input
            aria-label={labels.search}
            className="placeholder:text-muted-foreground w-full bg-transparent text-sm outline-none"
            onChange={(event) => setQuery(event.target.value)}
            placeholder={labels.search}
            type="search"
            value={query}
          />
        </label>
        {shown.length === 0 ? <p className="text-muted-foreground text-sm">{labels.noResults}</p> : null}
        <nav aria-label={labels.menu} className="flex flex-col gap-1">
          {shown.map((group) => (
            // Open while searching, and for the group that holds the page being read.
            <details
              className="group"
              key={`${group.name}-${wanted}`}
              open={Boolean(wanted) || group.pages.some((page) => page.slug === current)}
            >
              <summary className="flex min-h-9 cursor-pointer list-none items-center justify-between gap-2 text-sm font-semibold">
                {group.name}
                <ChevronDown
                  aria-hidden="true"
                  className="text-muted-foreground size-4 -rotate-90 group-open:rotate-0 rtl:rotate-90 rtl:group-open:rotate-0"
                />
              </summary>
              <ul className="mb-2 flex flex-col border-s">
                {group.pages.map((page) => (
                  <li key={page.slug}>
                    <Link
                      aria-current={page.slug === current ? "page" : undefined}
                      className="text-muted-foreground hover:text-foreground aria-[current=page]:border-foreground aria-[current=page]:text-foreground -ms-px block border-s border-transparent py-1.5 ps-4 text-sm aria-[current=page]:font-medium"
                      href={`${basePath}/${page.slug}`}
                      onClick={() => setOpen(false)}
                      prefetch={false}
                    >
                      {page.title}
                    </Link>
                  </li>
                ))}
              </ul>
            </details>
          ))}
        </nav>
      </div>
    </div>
  );
}

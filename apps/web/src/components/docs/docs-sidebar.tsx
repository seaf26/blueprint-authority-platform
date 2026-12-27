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
        className="flex min-h-11 items-center justify-between rounded-md border px-3 text-sm @4xl:hidden"
        onClick={() => setOpen(!open)}
        type="button"
      >
        {labels.menu}
        <ChevronDown aria-hidden="true" className={`size-4 ${open ? "rotate-180" : ""}`} />
      </button>
      <div className={`flex-col gap-4 @4xl:flex ${open ? "flex" : "hidden"}`}>
        <label className="focus-within:ring-(--docs-link) hover:border-(--docs-link) flex min-h-10 items-center gap-2 rounded-md border px-3 focus-within:ring-2">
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
              <summary className="hover:bg-(--docs-link)/10 hover:text-(--docs-link) flex min-h-9 cursor-pointer list-none items-center justify-between gap-2 rounded-md px-2 text-sm font-semibold transition-colors">
                {group.name}
                <ChevronDown
                  aria-hidden="true"
                  className="text-(--docs-link) size-4 -rotate-90 group-open:rotate-0 rtl:rotate-90 rtl:group-open:rotate-0"
                />
              </summary>
              <ul className="ms-2 mb-2 flex flex-col border-s">
                {group.pages.map((page) => (
                  <li key={page.slug}>
                    <Link
                      aria-current={page.slug === current ? "page" : undefined}
                      className="text-muted-foreground hover:bg-(--docs-link)/10 hover:text-(--docs-link) aria-[current=page]:border-(--docs-link) aria-[current=page]:bg-(--docs-link)/15 aria-[current=page]:text-(--docs-link) -ms-px block rounded-e-md border-s-2 border-transparent py-1.5 ps-4 pe-2 text-sm transition-colors aria-[current=page]:font-semibold"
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

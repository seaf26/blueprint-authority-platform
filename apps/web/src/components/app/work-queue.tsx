"use client";

import type { ReactNode } from "react";
import { useState } from "react";

import Link from "next/link";

import { PageSection } from "@/components/app/page-frame";
import { StatusBadge, type StatusKey } from "@/components/app/status-badge";
import { EmptyState } from "@/components/empty-state";
import { buttonVariants } from "@/components/ui/button";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

export type WorkQueueItem = {
  readonly id: string;
  readonly title: string;
  readonly context?: string;
  readonly href: string;
  readonly status?: StatusKey;
};

export type WorkQueueGroup = {
  readonly id: string;
  readonly title: string;
  readonly items: readonly WorkQueueItem[];
  readonly more?: string;
  readonly unavailable?: boolean;
};

type WorkQueueProps = {
  readonly locale: DashboardLocale;
  readonly title: ReactNode;
  readonly groups: readonly WorkQueueGroup[];
  readonly openLabel: string;
  readonly unavailableNote: string;
  readonly emptyTitle: string;
  readonly emptyDescription: string;
  /** Where to go when nothing is waiting. Optional: a link under the empty message. */
  readonly emptyAction?: { readonly label: string; readonly href: string };
  /** Words for the filter chips, shown when more than one kind of item is waiting. */
  readonly filter?: { readonly label: string; readonly all: string };
};

const BAR: Partial<Record<StatusKey, string>> = {
  overdue: "bg-destructive",
  "at-risk": "bg-warning",
  "in-review": "bg-info",
};

/** "Needs me now": waiting items grouped by kind. A group the account cannot read says so; it never shows an empty list as if nothing were wrong. */
export function WorkQueue({
  locale,
  title,
  groups,
  openLabel,
  unavailableNote,
  emptyTitle,
  emptyDescription,
  emptyAction,
  filter,
}: WorkQueueProps) {
  const [selected, setSelected] = useState("all");
  const visible = groups.filter((group) => group.items.length > 0 || group.unavailable);
  if (visible.length === 0) {
    return (
      <PageSection title={title}>
        <EmptyState
          action={
            emptyAction ? (
              <Link
                className={buttonVariants({ variant: "outline", className: "min-h-11 px-4" })}
                href={emptyAction.href}
                prefetch={false}
              >
                {emptyAction.label}
              </Link>
            ) : undefined
          }
          description={emptyDescription}
          title={emptyTitle}
        />
      </PageSection>
    );
  }
  const total = visible.reduce((sum, group) => sum + group.items.length, 0);
  const active = visible.some((group) => group.id === selected) ? selected : "all";
  const shown = active === "all" ? visible : visible.filter((group) => group.id === active);
  const chips =
    filter && visible.length > 1
      ? [
          { id: "all", label: filter.all, count: total },
          ...visible.map((group) => ({ id: group.id, label: group.title, count: group.items.length })),
        ]
      : [];
  return (
    <PageSection
      action={
        total > 0 ? (
          <span className="bg-primary text-primary-foreground rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums">
            {total}
          </span>
        ) : undefined
      }
      title={title}
    >
      <div className="flex flex-col gap-6">
        {chips.length > 0 ? (
          <fieldset className="m-0 flex min-w-0 flex-wrap gap-2 border-0 p-0">
            <legend className="sr-only">{filter?.label}</legend>
            {chips.map((chip) => (
              <button
                aria-pressed={chip.id === active}
                className={`inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm font-medium transition-colors ${chip.id === active ? "border-primary bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
                key={chip.id}
                onClick={() => setSelected(chip.id)}
                type="button"
              >
                {chip.label}
                <span className="tabular-nums opacity-80">{chip.count}</span>
              </button>
            ))}
          </fieldset>
        ) : null}
        {shown.map((group) => (
          <section key={group.id} aria-labelledby={`queue-${group.id}`} className="flex flex-col gap-2">
            <h3 className="text-muted-foreground text-xs font-semibold tracking-wide" id={`queue-${group.id}`}>
              {group.title}
            </h3>
            {group.unavailable ? (
              <p className="text-muted-foreground text-sm" role="status">
                {unavailableNote}
              </p>
            ) : (
              <ul className="divide-y rounded-lg border">
                {group.items.map((item) => (
                  <li
                    className="relative flex flex-wrap items-center justify-between gap-3 px-4 py-3 ps-5"
                    key={item.id}
                  >
                    <span
                      aria-hidden="true"
                      className={`absolute inset-y-3 start-0 w-1 rounded-full ${(item.status && BAR[item.status]) || "bg-border"}`}
                    />
                    <div className="min-w-0 flex-1 basis-56">
                      <p className="truncate text-sm font-medium" dir="auto">
                        {item.title}
                      </p>
                      {item.context ? <p className="text-muted-foreground text-[0.8125rem]">{item.context}</p> : null}
                    </div>
                    <div className="flex items-center gap-3">
                      {item.status ? <StatusBadge locale={locale} status={item.status} /> : null}
                      <Link
                        className={buttonVariants({ variant: "outline", className: "min-h-11 px-4" })}
                        href={item.href}
                        prefetch={false}
                      >
                        {openLabel}
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {group.more ? <p className="text-muted-foreground text-sm">{group.more}</p> : null}
          </section>
        ))}
      </div>
    </PageSection>
  );
}

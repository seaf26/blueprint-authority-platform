import type { ReactNode } from "react";

import Link from "next/link";

import { EmptyState } from "@/components/empty-state";
import { StatusBadge, type StatusKey } from "@/components/app/status-badge";
import { PageSection } from "@/components/app/page-frame";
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
};

/** "Needs me now": waiting items grouped by kind. A group the account cannot read says so; it never shows an empty list as if nothing were wrong. */
export function WorkQueue({ locale, title, groups, openLabel, unavailableNote, emptyTitle, emptyDescription }: WorkQueueProps) {
  const visible = groups.filter((group) => group.items.length > 0 || group.unavailable);
  if (visible.length === 0) {
    return (
      <PageSection title={title}>
        <EmptyState title={emptyTitle} description={emptyDescription} />
      </PageSection>
    );
  }
  return (
    <PageSection title={title}>
      <div className="flex flex-col gap-6">
        {visible.map((group) => (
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
                  <li className="flex flex-wrap items-center justify-between gap-3 px-4 py-3" key={item.id}>
                    <div className="min-w-0 flex-1 basis-56">
                      <p className="truncate text-sm font-medium" dir="auto">
                        {item.title}
                      </p>
                      {item.context ? <p className="text-muted-foreground text-[0.8125rem]">{item.context}</p> : null}
                    </div>
                    <div className="flex items-center gap-3">
                      {item.status ? <StatusBadge locale={locale} status={item.status} /> : null}
                      <Link className="text-sm font-medium underline-offset-4 hover:underline" href={item.href} prefetch={false}>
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

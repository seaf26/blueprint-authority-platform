import Link from "next/link";

import { PageFrame, PageSection } from "@/components/app/page-frame";
import { PageHeader } from "@/components/app/page-header";
import { StatStrip } from "@/components/app/stat-strip";
import { WorkQueue, type WorkQueueGroup } from "@/components/app/work-queue";
import { EmptyState } from "@/components/empty-state";
import { interpolate, type DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { roleHomeCopy } from "@/lib/i18n/role-home-copy";

import { capItems, homeCounts } from "../role-home.mjs";
import type { HomeGroup, HomeKind } from "../role-home.mjs";

const QUEUE_CAP = 5;
const PROJECT_CAP = 6;

type ProjectRow = { readonly id: string; readonly label: string; readonly stage?: string | null };

type RoleHomeProps = {
  readonly locale: DashboardLocale;
  readonly kind: Exclude<HomeKind, "portfolio">;
  readonly companyLabel: string;
  readonly groups: readonly HomeGroup[];
  readonly projects: readonly ProjectRow[];
  readonly projectsComplete: boolean;
};

/** The first screen after sign-in: what is waiting on this person, then their projects. */
export function RoleHome({ locale, kind, companyLabel, groups, projects, projectsComplete }: RoleHomeProps) {
  const copy = roleHomeCopy[locale];
  const numbers = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-US");
  const counts = homeCounts(groups, projects.length);
  const queueGroups: WorkQueueGroup[] = groups.map((group) => {
    const { shown, more } = capItems(group.items, QUEUE_CAP);
    return {
      id: group.id,
      title: group.title,
      unavailable: group.unavailable,
      items: shown,
      more: more > 0 ? interpolate(copy.needs.more, { count: numbers.format(more) }) : undefined,
    };
  });
  const { shown: shownProjects, more: moreProjects } = capItems(projects, PROJECT_CAP);
  const projectCount = projectsComplete ? numbers.format(counts.projects) : `${numbers.format(counts.projects)}+`;

  return (
    <PageFrame locale={locale}>
      <PageHeader
        locale={locale}
        title={copy.title}
        breadcrumb={[{ label: copy.roleLabel[kind] }]}
        meta={companyLabel}
        description={copy.description[kind]}
      />
      <StatStrip
        label={copy.tiles.label}
        tiles={[
          { id: "waiting", label: copy.tiles.waiting.label, value: numbers.format(counts.waiting), note: copy.tiles.waiting.note },
          { id: "late", label: copy.tiles.late.label, value: numbers.format(counts.late), note: copy.tiles.late.note },
          { id: "projects", label: copy.tiles.projects.label, value: projectCount, note: copy.tiles.projects.note },
        ]}
      />
      <WorkQueue
        emptyDescription={copy.needs.emptyDescription}
        emptyTitle={copy.needs.emptyTitle}
        groups={queueGroups}
        locale={locale}
        openLabel={copy.needs.open}
        title={copy.needs.title}
        unavailableNote={copy.needs.unavailable}
      />
      <PageSection
        action={
          <Link className="text-sm font-medium underline-offset-4 hover:underline" href="/dashboard/projects" prefetch={false}>
            {copy.projects.all}
          </Link>
        }
        title={copy.projects.title}
      >
        {shownProjects.length === 0 ? (
          <EmptyState title={copy.projects.empty} />
        ) : (
          <ul className="divide-y rounded-lg border">
            {shownProjects.map((project) => (
              <li className="flex flex-wrap items-center justify-between gap-3 px-4 py-3" key={project.id}>
                <Link
                  className="min-w-0 truncate text-sm font-medium underline-offset-4 hover:underline"
                  dir="auto"
                  href={`/dashboard/projects/${encodeURIComponent(project.id)}`}
                  prefetch={false}
                >
                  {project.label}
                </Link>
                {project.stage ? <span className="text-muted-foreground text-[0.8125rem]">{project.stage}</span> : null}
              </li>
            ))}
          </ul>
        )}
        {moreProjects > 0 ? (
          <p className="text-muted-foreground mt-2 text-sm">{interpolate(copy.projects.more, { count: numbers.format(moreProjects) })}</p>
        ) : null}
      </PageSection>
    </PageFrame>
  );
}


import Link from "next/link";

import { PageFrame, PageSection } from "@/components/app/page-frame";
import { PageHeader } from "@/components/app/page-header";
import { StatStrip } from "@/components/app/stat-strip";
import { WorkQueue, type WorkQueueGroup } from "@/components/app/work-queue";
import { EmptyState } from "@/components/empty-state";
import { buttonVariants } from "@/components/ui/button";
import { type DashboardLocale, interpolate } from "@/lib/i18n/dashboard-locale";
import { roleHomeCopy } from "@/lib/i18n/role-home-copy";

import type { HomeGroup, HomeKind } from "../role-home.mjs";
import { capItems, homeCounts } from "../role-home.mjs";

const QUEUE_CAP = 5;
const PROJECT_CAP = 6;

export type ProjectStageKey = "design" | "tenderReady" | "contractDraft" | "contractActive" | "siteActive";
const STAGE_ORDER: readonly ProjectStageKey[] = [
  "design",
  "tenderReady",
  "contractDraft",
  "contractActive",
  "siteActive",
];

type ProjectFacts = {
  readonly location: string | null;
  readonly siteArea: number | null;
  readonly gfa: number | null;
  readonly budget: { readonly minor: number; readonly currency: string } | null;
};

type ProjectRow = {
  readonly id: string;
  readonly label: string;
  /** The Design view an outside consultant needs to open this project, for example `?phase=Design&design_discipline=civil`. */
  readonly query?: string;
  /** Where Open goes when the project page itself is closed to this person, as for a contractor. */
  readonly href?: string;
  readonly stage?: ProjectStageKey | null;
  readonly profile?: ProjectFacts | null;
};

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
          {
            id: "waiting",
            label: copy.tiles.waiting.label,
            value: numbers.format(counts.waiting),
            note: copy.tiles.waiting.note,
            tone: counts.waiting > 0 ? "info" : "ok",
          },
          {
            id: "late",
            label: copy.tiles.late.label,
            value: numbers.format(counts.late),
            note: copy.tiles.late.note,
            tone: counts.late > 0 ? "alert" : "ok",
          },
          { id: "projects", label: copy.tiles.projects.label, value: projectCount, note: copy.tiles.projects.note },
        ]}
      />
      <WorkQueue
        emptyDescription={copy.needs.emptyDescription}
        emptyAction={{ label: copy.needs.emptyAction, href: "/dashboard/projects" }}
        emptyTitle={copy.needs.emptyTitle}
        filter={{ label: copy.needs.filterLabel, all: copy.needs.filterAll }}
        groups={queueGroups}
        locale={locale}
        openLabel={copy.needs.open}
        title={copy.needs.title}
        unavailableNote={copy.needs.unavailable}
      />
      <PageSection
        action={
          <Link
            className="text-sm font-medium underline-offset-4 hover:underline"
            href="/dashboard/projects"
            prefetch={false}
          >
            {copy.projects.all}
          </Link>
        }
        title={copy.projects.title}
      >
        {shownProjects.length === 0 ? (
          <EmptyState title={copy.projects.empty} />
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2">
            {shownProjects.map((project) => (
              <li className="bg-card flex flex-col gap-4 rounded-lg border p-5" key={project.id}>
                <div className="flex min-w-0 flex-col gap-2">
                  <p className="truncate text-base leading-6 font-semibold" dir="auto">
                    {project.label}
                  </p>
                </div>
                {project.profile ? (
                  <FactsRow copy={copy.projects} facts={project.profile} locale={locale} numbers={numbers} />
                ) : null}
                {project.stage ? <StageBar copy={copy.projects} numbers={numbers} stage={project.stage} /> : null}
                <Link
                  className={buttonVariants({ variant: "outline", className: "min-h-11 w-fit px-4" })}
                  href={project.href ?? `/dashboard/projects/${encodeURIComponent(project.id)}${project.query ?? ""}`}
                  prefetch={false}
                >
                  {copy.projects.open}
                </Link>
              </li>
            ))}
          </ul>
        )}
        {moreProjects > 0 ? (
          <p className="text-muted-foreground mt-2 text-sm">
            {interpolate(copy.projects.more, { count: numbers.format(moreProjects) })}
          </p>
        ) : null}
      </PageSection>
    </PageFrame>
  );
}

/** Where a project is: five steps from design to site works, the reached ones filled. Wording comes from the stage names, not colour alone. */
function StageBar({
  stage,
  copy,
  numbers,
}: {
  readonly stage: ProjectStageKey;
  readonly copy: (typeof roleHomeCopy)["en"]["projects"];
  readonly numbers: Intl.NumberFormat;
}) {
  const step = STAGE_ORDER.indexOf(stage) + 1;
  return (
    <div className="flex flex-col gap-2">
      <div aria-hidden="true" className="flex gap-1">
        {STAGE_ORDER.map((key, index) => (
          <span className={`h-1 flex-1 rounded-full ${index < step ? "bg-primary" : "bg-border"}`} key={key} />
        ))}
      </div>
      <p className="text-muted-foreground flex justify-between gap-2 text-[0.8125rem]">
        <span>
          {copy.stage}: <span className="text-foreground font-medium">{copy.stages[stage]}</span>
        </span>
        <span className="tabular-nums">{interpolate(copy.stageOf, { step: numbers.format(step) })}</span>
      </p>
    </div>
  );
}

/** Site area, floor area and budget, only the ones the project has. The budget arrives only for the owner company. */
function FactsRow({
  facts,
  copy,
  numbers,
  locale,
}: {
  readonly facts: ProjectFacts;
  readonly copy: (typeof roleHomeCopy)["en"]["projects"];
  readonly numbers: Intl.NumberFormat;
  readonly locale: DashboardLocale;
}) {
  const compact = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-US", {
    notation: "compact",
    maximumFractionDigits: 1,
  });
  const items: { readonly key: string; readonly label: string; readonly value: string }[] = [];
  if (facts.siteArea !== null)
    items.push({
      key: "site",
      label: copy.facts.site,
      value: interpolate(copy.facts.squareMetres, { value: numbers.format(facts.siteArea) }),
    });
  if (facts.gfa !== null)
    items.push({
      key: "gfa",
      label: copy.facts.floorArea,
      value: interpolate(copy.facts.squareMetres, { value: numbers.format(facts.gfa) }),
    });
  if (facts.budget)
    items.push({
      key: "budget",
      label: copy.facts.budget,
      value: `${facts.budget.currency} ${compact.format(facts.budget.minor / 100)}`,
    });
  if (items.length === 0 && !facts.location) return null;
  return (
    <div className="flex flex-col gap-3 border-y py-3">
      {facts.location ? (
        <p className="text-muted-foreground text-[0.8125rem]" dir="auto">
          {facts.location}
        </p>
      ) : null}
      {items.length > 0 ? (
        <dl className="grid grid-cols-3 gap-3">
          {items.map((item) => (
            <div className="flex min-w-0 flex-col gap-1" key={item.key}>
              <dt className="text-muted-foreground text-[0.6875rem] font-semibold tracking-wide uppercase rtl:tracking-normal">
                {item.label}
              </dt>
              <dd className="truncate text-sm font-semibold tabular-nums" dir="ltr">
                {item.value}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
    </div>
  );
}

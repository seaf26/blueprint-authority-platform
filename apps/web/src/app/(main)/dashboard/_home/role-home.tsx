import Link from "next/link";

import { PageFrame, PageSection } from "@/components/app/page-frame";
import { STATUS_LABELS, StatusBadge } from "@/components/app/status-badge";
import { EmptyState } from "@/components/empty-state";
import { buttonVariants } from "@/components/ui/button";
import { type DashboardLocale, dashboardMessages, interpolate } from "@/lib/i18n/dashboard-locale";
import { formatProjectDateTime } from "@/lib/i18n/project-date";
import { roleHomeCopy } from "@/lib/i18n/role-home-copy";

import { activityActionKey, activityRecordHref } from "../projects/[projectId]/activity/activity-log.mjs";
import type { HomeGroup, HomeKind } from "../role-home.mjs";
import { capItems } from "../role-home.mjs";
import { BRIEF_LINK, DraftSentence, LeftOffPanel } from "./left-off";
import type { HomeAction, HomeActions } from "./load-actions";
import { TIME_ZONE } from "./load-shared";
import { actionsPerDay, briefFacts, stageCounts, statusMix, type WaitingRow, waitingRows } from "./morning-brief.mjs";

const WAITING_CAP = 12;
const ACTIONS_SHOWN = 4;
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
  readonly accountId: string;
  readonly companyLabel: string;
  readonly groups: readonly HomeGroup[];
  readonly actions: HomeActions;
  readonly projects: readonly ProjectRow[];
  readonly projectsComplete: boolean;
  readonly now: number;
};

type Copy = (typeof roleHomeCopy)["en"];

/**
 * Home as a morning brief (owner pick 9 Dec 2026): three sentences on what matters today, each naming a record that is
 * also a link; the full waiting list in due order; then where you left off, your own last actions and a few numbers.
 */
export function RoleHome({
  locale,
  kind,
  accountId,
  companyLabel,
  groups,
  actions,
  projects,
  projectsComplete,
  now,
}: RoleHomeProps) {
  const copy = roleHomeCopy[locale];
  const numbers = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-US");
  const rows = waitingRows(groups);
  const facts = briefFacts(groups);
  const today = new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: TIME_ZONE,
  }).format(new Date(now));
  const projectCount = projectsComplete ? numbers.format(projects.length) : `${numbers.format(projects.length)}+`;
  const { shown: shownRows, more: moreRows } = capItems(rows, WAITING_CAP);
  const { shown: shownProjects, more: moreProjects } = capItems(projects, PROJECT_CAP);

  return (
    <PageFrame locale={locale}>
      <section aria-labelledby="home-day" className="flex flex-col gap-4 pt-2">
        <p className="text-muted-foreground text-sm">
          {companyLabel} · {copy.roleLabel[kind]}
        </p>
        <h1 className="text-3xl leading-tight font-semibold tracking-tight" id="home-day">
          {today}
        </h1>
        <div className="flex max-w-[62ch] flex-col gap-2 text-xl leading-relaxed text-pretty">
          <BriefLine copy={copy} facts={facts} numbers={numbers} />
          <p>
            {facts.total === 0
              ? copy.brief.none
              : interpolate(facts.total === 1 ? copy.brief.totalOne : copy.brief.total, {
                  count: numbers.format(facts.total),
                  projects:
                    projects.length === 1 && projectsComplete
                      ? copy.brief.projectOne
                      : interpolate(copy.brief.projectMany, { count: projectCount }),
                })}
            {facts.someUnavailable ? ` ${copy.brief.unavailable}` : ""}
          </p>
          <DraftSentence accountId={accountId} locale={locale} />
        </div>
      </section>

      <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <section aria-labelledby="home-waiting" className="flex min-w-0 flex-col gap-3">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="text-lg font-semibold" id="home-waiting">
              {copy.waiting.title}
            </h2>
            <span className="text-muted-foreground text-sm tabular-nums">
              {rows.length === 1
                ? copy.waiting.countOne
                : interpolate(copy.waiting.count, { count: numbers.format(rows.length) })}
            </span>
          </div>
          {rows.length === 0 ? (
            <EmptyState
              action={
                <Link
                  className={buttonVariants({ variant: "outline", className: "min-h-11 px-4" })}
                  href="/dashboard/projects"
                  prefetch={false}
                >
                  {copy.needs.emptyAction}
                </Link>
              }
              description={facts.someUnavailable ? copy.needs.unavailable : copy.needs.emptyDescription}
              title={copy.needs.emptyTitle}
            />
          ) : (
            <WaitingList locale={locale} rows={shownRows} />
          )}
          {moreRows > 0 ? (
            <p className="text-muted-foreground text-sm">
              {interpolate(copy.waiting.more, { count: numbers.format(moreRows) })}
            </p>
          ) : null}
          {facts.someUnavailable && rows.length > 0 ? (
            <p className="text-muted-foreground text-sm">{copy.needs.unavailable}</p>
          ) : null}
        </section>

        <aside className="flex flex-col gap-8">
          <LeftOffPanel accountId={accountId} locale={locale} />
          <LastActions actions={actions} copy={copy} locale={locale} />
          <Figures
            actions={actions}
            copy={copy}
            locale={locale}
            now={now}
            numbers={numbers}
            projects={projects}
            rows={rows}
          />
        </aside>
      </div>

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

/** "Template with {title} in it": the title becomes the link, the rest stays text. */
function LinkedSentence({
  template,
  row,
  values,
}: {
  template: string;
  row: WaitingRow;
  values: Record<string, string>;
}) {
  const [before, after = ""] = template.split("{title}");
  return (
    <>
      {interpolate(before, values)}
      <Link className={BRIEF_LINK} href={row.href} prefetch={false}>
        {row.title}
      </Link>
      {interpolate(after, values)}
    </>
  );
}

/** First sentence: the first late item, or else the first one due soon, or else that nothing is pressing. */
function BriefLine({
  copy,
  facts,
  numbers,
}: {
  readonly copy: Copy;
  readonly facts: ReturnType<typeof briefFacts>;
  readonly numbers: Intl.NumberFormat;
}) {
  if (facts.firstLate) {
    return (
      <p>
        <LinkedSentence
          row={facts.firstLate}
          template={copy.brief.lateOne}
          values={{ context: facts.firstLate.context ?? facts.firstLate.kind }}
        />
        {facts.lateCount > 1 ? interpolate(copy.brief.lateMore, { count: numbers.format(facts.lateCount - 1) }) : ""}
        {facts.soonCount > 0 ? interpolate(copy.brief.soonMore, { count: numbers.format(facts.soonCount) }) : ""}
      </p>
    );
  }
  if (facts.firstSoon) {
    return (
      <p>
        <LinkedSentence
          row={facts.firstSoon}
          template={copy.brief.soonOne}
          values={{ context: facts.firstSoon.context ?? facts.firstSoon.kind }}
        />
        {facts.soonCount > 1 ? interpolate(copy.brief.soonMore, { count: numbers.format(facts.soonCount - 1) }) : ""}
      </p>
    );
  }
  return <p>{copy.brief.calm}</p>;
}

/** The waiting items, late first. Each row: status (glyph and word), the item as a link, its detail and its kind. */
function WaitingList({ rows, locale }: { readonly rows: readonly WaitingRow[]; readonly locale: DashboardLocale }) {
  return (
    <ul className="border-foreground flex flex-col border-t">
      {rows.map((row) => (
        <li
          className="grid gap-x-4 gap-y-1 border-b py-3 sm:grid-cols-[8.5rem_minmax(0,1fr)_minmax(0,12rem)]"
          key={`${row.groupId}:${row.id}`}
        >
          <span className="sm:pt-0.5">
            <StatusBadge locale={locale} status={row.status ?? "pending"} />
          </span>
          <span className="flex min-w-0 flex-col gap-0.5">
            <Link
              className="truncate font-medium underline-offset-4 hover:underline focus-visible:underline"
              dir="auto"
              href={row.href}
              prefetch={false}
            >
              {row.title}
            </Link>
            {row.context ? (
              <span className="text-muted-foreground truncate text-[0.8125rem]" dir="auto">
                {row.context}
              </span>
            ) : null}
          </span>
          <span className="text-muted-foreground text-[0.8125rem] sm:text-end">{row.kind}</span>
        </li>
      ))}
    </ul>
  );
}

function actionLabel(action: HomeAction, locale: DashboardLocale) {
  const copy = dashboardMessages[locale].activityLog;
  const key = activityActionKey(action.action);
  return key && key in copy.actions
    ? copy.actions[key as keyof typeof copy.actions]
    : interpolate(copy.actions.fallback, { phase: copy.phases[action.phase] });
}

/** The person's own last few actions, newest first, each with its project and time. */
function LastActions({
  actions,
  copy,
  locale,
}: {
  readonly actions: HomeActions;
  readonly copy: Copy;
  readonly locale: DashboardLocale;
}) {
  const shown = actions.items.slice(0, ACTIONS_SHOWN);
  return (
    <section aria-labelledby="home-actions" className="flex flex-col gap-2">
      <h2 className="text-lg font-semibold" id="home-actions">
        {copy.actions.title}
      </h2>
      {actions.status === "unavailable" ? (
        <p className="text-muted-foreground text-sm">{copy.actions.unavailable}</p>
      ) : shown.length === 0 ? (
        <p className="text-muted-foreground text-sm">{copy.actions.empty}</p>
      ) : (
        <ol className="flex flex-col">
          {shown.map((action) => {
            const href = activityRecordHref(action.projectId, action, { canOpenTransmittals: false });
            const label = actionLabel(action, locale);
            return (
              <li className="flex flex-col gap-0.5 border-b py-2 text-sm" key={action.id}>
                {href ? (
                  <Link className="font-medium underline-offset-4 hover:underline" href={href} prefetch={false}>
                    {label}
                  </Link>
                ) : (
                  <span className="font-medium">{label}</span>
                )}
                <span className="text-muted-foreground text-[0.8125rem]">
                  <span dir="auto">{action.projectLabel}</span> ·{" "}
                  <time className="tabular-nums" dateTime={action.occurredAt}>
                    {formatProjectDateTime(action.occurredAt, locale, TIME_ZONE)}
                  </time>
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

const MIX_TONE: Record<string, string> = {
  overdue: "bg-destructive",
  "at-risk": "bg-warning",
  "in-review": "bg-info",
  pending: "bg-muted-foreground/50",
};

/** Three small figures from data already on the page: waiting by status, own actions per day, projects by stage. */
function Figures({
  rows,
  actions,
  projects,
  copy,
  locale,
  numbers,
  now,
}: {
  readonly rows: readonly WaitingRow[];
  readonly actions: HomeActions;
  readonly projects: readonly ProjectRow[];
  readonly copy: Copy;
  readonly locale: DashboardLocale;
  readonly numbers: Intl.NumberFormat;
  readonly now: number;
}) {
  const mix = statusMix(rows);
  const total = rows.length;
  const days = actionsPerDay(actions.items, now, TIME_ZONE);
  const peak = Math.max(1, ...days.map((day) => day.count));
  const weekTotal = days.reduce((sum, day) => sum + day.count, 0);
  const weekday = new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", { weekday: "narrow", timeZone: "UTC" });
  const dayLong = new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", {
    weekday: "long",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
  const stages = stageCounts(projects, STAGE_ORDER);
  const stagePeak = Math.max(1, ...stages.stages.map((stage) => stage.count));

  return (
    <section aria-labelledby="home-figures" className="flex flex-col gap-6">
      <h2 className="sr-only" id="home-figures">
        {copy.figures.title}
      </h2>

      <figure className="border-foreground flex flex-col gap-3 border-t pt-3">
        <figcaption className="text-muted-foreground text-[0.8125rem]">{copy.figures.mixTitle}</figcaption>
        {total === 0 ? (
          <p className="text-sm">{copy.figures.mixEmpty}</p>
        ) : (
          <>
            <div aria-hidden="true" className="flex h-2.5 gap-0.5 overflow-hidden rounded-sm">
              {mix.map((part) => (
                <span className={MIX_TONE[part.status]} key={part.status} style={{ flexGrow: part.count }} />
              ))}
            </div>
            <ul className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
              {mix.map((part) => (
                <li className="flex items-center justify-between gap-2" key={part.status}>
                  <span className="flex items-center gap-1.5">
                    <span aria-hidden="true" className={`size-2 rounded-[2px] ${MIX_TONE[part.status]}`} />
                    {STATUS_LABELS[locale][part.status]}
                  </span>
                  <span className="font-medium tabular-nums">{numbers.format(part.count)}</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </figure>

      {actions.status === "ready" ? (
        <figure className="border-foreground flex flex-col gap-3 border-t pt-3">
          <figcaption className="text-muted-foreground flex justify-between gap-2 text-[0.8125rem]">
            <span>{copy.figures.weekTitle}</span>
            <span className="text-foreground font-medium tabular-nums">
              {interpolate(copy.figures.weekTotal, { count: numbers.format(weekTotal) })}
            </span>
          </figcaption>
          <ol className="flex h-20 items-end gap-1.5">
            {days.map((day) => {
              const date = new Date(`${day.day}T12:00:00Z`);
              return (
                <li className="flex h-full flex-1 flex-col items-center justify-end gap-1" key={day.day}>
                  <span className="sr-only">
                    {dayLong.format(date)}: {numbers.format(day.count)}
                  </span>
                  <span
                    aria-hidden="true"
                    className={`w-full rounded-t-[2px] ${day.count > 0 ? "bg-foreground" : "bg-border"}`}
                    style={{ height: `${Math.max(4, (day.count / peak) * 100)}%` }}
                    title={`${dayLong.format(date)}: ${numbers.format(day.count)}`}
                  />
                  <span aria-hidden="true" className="text-muted-foreground text-[0.6875rem]">
                    {weekday.format(date)}
                  </span>
                </li>
              );
            })}
          </ol>
        </figure>
      ) : null}

      {projects.length > 0 ? (
        <figure className="border-foreground flex flex-col gap-2 border-t pt-3">
          <figcaption className="text-muted-foreground text-[0.8125rem]">{copy.figures.stagesTitle}</figcaption>
          <ul className="flex flex-col gap-1.5 text-sm">
            {stages.stages.map(({ stage, count }) => (
              <li className="grid grid-cols-[minmax(0,1fr)_5rem_1.5rem] items-center gap-2" key={stage}>
                <span className="truncate">{copy.projects.stages[stage]}</span>
                <span aria-hidden="true" className="bg-border h-1.5 overflow-hidden rounded-full">
                  <span
                    className="bg-foreground block h-1.5 rounded-full"
                    style={{ width: `${(count / stagePeak) * 100}%` }}
                  />
                </span>
                <span className="text-end font-medium tabular-nums">{numbers.format(count)}</span>
              </li>
            ))}
          </ul>
          {stages.unknown > 0 ? (
            <p className="text-muted-foreground text-xs">
              {interpolate(copy.figures.stagesUnknown, { count: numbers.format(stages.unknown) })}
            </p>
          ) : null}
        </figure>
      ) : null}
    </section>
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

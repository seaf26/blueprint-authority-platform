import Link from "next/link";

import { PageFrame } from "@/components/app/page-frame";
import { STATUS_LABELS, StatusBadge } from "@/components/app/status-badge";
import { EmptyState } from "@/components/empty-state";
import { buttonVariants } from "@/components/ui/button";
import type { AttendanceOverview } from "@/lib/company/attendance";
import type { LeaveOverview } from "@/lib/company/leave";
import type { LoanOverview } from "@/lib/company/loans";
import type { OvertimeOverview } from "@/lib/company/overtime";
import type { WorkersOverview } from "@/lib/company/workers";
import { type DashboardLocale, dashboardMessages, interpolate } from "@/lib/i18n/dashboard-locale";
import { oneLanguage } from "@/lib/i18n/one-language.mjs";
import { formatProjectDateTime } from "@/lib/i18n/project-date";
import { roleHomeCopy } from "@/lib/i18n/role-home-copy";
import { stockCopy } from "@/lib/i18n/stock-copy";
import type { ProjectPart } from "@/navigation/sidebar/project-parts";

import {
  PartLinks,
  PartTiles,
  type ProjectStageKey,
  STAGE_ORDER,
  StageBar,
  statusLines,
} from "../_components/project-parts";
import { activityActionKey, activityRecordHref } from "../projects/[projectId]/activity/activity-log.mjs";
import type { HomeGroup, HomeKind } from "../role-home.mjs";
import { capItems } from "../role-home.mjs";
import { AiHelpersRow } from "./ai-helpers-row";
import { HomeAttendance } from "./home-attendance";
import { HomeLeave } from "./home-leave";
import { HomeLoans } from "./home-loans";
import { HomeOvertime } from "./home-overtime";
import { HomeWorkers } from "./home-workers";
import { BRIEF_LINK, DraftSentence, LeftOffPanel } from "./left-off";
import type { HomeAction, HomeActions } from "./load-actions";
import type { ProjectStatus } from "./load-project-status";
import { TIME_ZONE } from "./load-shared";
import type { HomeStore } from "./load-stock";
import { actionsPerDay, briefFacts, stageCounts, statusMix, type WaitingRow, waitingRows } from "./morning-brief.mjs";

const WAITING_CAP = 12;
const ACTIONS_SHOWN = 4;
const PROJECT_CAP = 6;
/** Owners see each project's status here without choosing a project (owner report 2026-12-10). */
const OWNER_PROJECT_CAP = 24;

type ProjectFacts = {
  readonly location: string | null;
  readonly siteArea: number | null;
  readonly gfa: number | null;
  readonly budget: { readonly minor: number; readonly currency: string } | null;
};

/** With one or two projects each gets a full-width card with its parts as tiles; more than that and the cards go compact. */
const ROOMY_PROJECTS = 2;

type ProjectRow = {
  readonly id: string;
  readonly label: string;
  /** The Design view an outside consultant needs to open this project, for example `?phase=Design&design_discipline=civil`. */
  readonly query?: string;
  /** Where Open goes when the project page itself is closed to this person, as for a contractor. */
  readonly href?: string;
  readonly stage?: ProjectStageKey | null;
  readonly profile?: ProjectFacts | null;
  readonly status?: ProjectStatus | null;
  /** The project's parts this person can open, in lifecycle order. */
  readonly parts?: readonly ProjectPart[];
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
  /** Spec 366: the stores this person keeps. */
  readonly stores: readonly HomeStore[];
  /** Spec 371: null when the person has no attendance to see. */
  readonly attendance: AttendanceOverview | null;
  /** Spec 373: null when the person has no daily-paid workers to see. */
  readonly workers: WorkersOverview | null;
  /** Spec 377: null when the person has no leave to see. */
  readonly leave: LeaveOverview | null;
  /** Spec 378: null when the person has no overtime to see. */
  readonly overtime: OvertimeOverview | null;
  /** Spec 379: null when the person has no loans to see. */
  readonly loans: LoanOverview | null;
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
  stores,
  attendance,
  workers,
  leave,
  overtime,
  loans,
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
  const { shown: shownProjects, more: moreProjects } = capItems(
    projects,
    kind === "owner" ? OWNER_PROJECT_CAP : PROJECT_CAP,
  );
  const roomy = shownProjects.length <= ROOMY_PROJECTS;
  // A storekeeper works in a store, not on a project's pages: no empty projects list for them.
  const storesOnly = stores.length > 0 && projects.length === 0;

  const tileCount = (value: number) => numbers.format(value);

  return (
    <PageFrame locale={locale}>
      {/* Layout A "command center" (owner 16 Dec 2026, "doesnt look like premium dashboard"): a short header, a row of
          number tiles, then today's tasks and projects beside a side column of figures and recent work. */}
      <section aria-labelledby="home-day" className="flex flex-col gap-1.5 pt-2">
        <p className="text-muted-foreground text-sm">
          {companyLabel} · {copy.roleLabel[kind]}
        </p>
        <h1 className="text-2xl leading-tight font-semibold tracking-tight" id="home-day">
          {today}
        </h1>
        <div className="text-muted-foreground flex max-w-[70ch] flex-col gap-1 text-sm leading-relaxed text-pretty sm:text-base">
          <BriefLine copy={copy} facts={facts} numbers={numbers} />
          <DraftSentence accountId={accountId} locale={locale} />
          {facts.someUnavailable ? <p>{copy.brief.unavailable}</p> : null}
        </div>
      </section>

      <section aria-label={copy.numberTiles.label}>
        <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="home-tiles">
          <Tile href="#home-waiting" label={copy.numberTiles.waiting} value={tileCount(facts.total)} />
          <Tile
            href="#home-waiting"
            label={copy.numberTiles.late}
            tone={facts.lateCount > 0 ? "danger" : undefined}
            value={tileCount(facts.lateCount)}
          />
          <Tile
            href="#home-waiting"
            label={copy.numberTiles.soon}
            tone={facts.soonCount > 0 ? "warning" : undefined}
            value={tileCount(facts.soonCount)}
          />
          {storesOnly ? (
            <Tile
              href="/dashboard/company/stock"
              label={stockCopy[locale].title}
              value={numbers.format(stores.length)}
            />
          ) : (
            <Tile href="/dashboard/projects" label={copy.numberTiles.projects} value={projectCount} />
          )}
        </ul>
      </section>

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(16rem,22rem)]">
        <div className="flex min-w-0 flex-col gap-6">
          {/* Owner report 2026-12-10: what waits on the person comes first; a list with nothing in it is left out. */}
          {rows.length > 0 ? (
            <section
              aria-labelledby="home-waiting"
              className="bg-card flex min-w-0 scroll-mt-20 flex-col gap-3 rounded-xl border p-4 sm:p-5"
              id="home-waiting-card"
            >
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
              <WaitingList locale={locale} rows={shownRows} />
              {/* UX plan step 2 (11 Dec 2026): the rest of the list opens here, so every task has a link. */}
              {moreRows > 0 ? (
                <details className="group">
                  <summary className="text-muted-foreground hover:text-foreground cursor-pointer text-sm font-medium">
                    {interpolate(copy.waiting.more, { count: numbers.format(moreRows) })}
                  </summary>
                  <div className="pt-3">
                    <WaitingList locale={locale} rows={rows.slice(WAITING_CAP)} />
                  </div>
                </details>
              ) : null}
              {facts.someUnavailable ? <p className="text-muted-foreground text-sm">{copy.needs.unavailable}</p> : null}
            </section>
          ) : null}

          {attendance ? <HomeAttendance locale={locale} overview={attendance} /> : null}

          {workers ? <HomeWorkers locale={locale} overview={workers} /> : null}

          {leave ? <HomeLeave locale={locale} overview={leave} /> : null}

          {overtime ? <HomeOvertime locale={locale} overview={overtime} /> : null}
          {loans ? <HomeLoans locale={locale} overview={loans} /> : null}

          {stores.length > 0 ? <KeptStores locale={locale} stores={stores} /> : null}

          {storesOnly ? null : (
            <section aria-labelledby="home-projects" className="flex min-w-0 flex-col gap-3">
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="text-lg font-semibold" id="home-projects">
                  {copy.projects.title}
                </h2>
                <Link
                  className="text-sm font-medium underline-offset-4 hover:underline"
                  href="/dashboard/projects"
                  prefetch={false}
                >
                  {copy.projects.all}
                </Link>
              </div>
              {shownProjects.length === 0 ? (
                <EmptyState title={copy.projects.empty} />
              ) : (
                <ul className={roomy ? "grid gap-4" : "grid gap-4 xl:grid-cols-2"}>
                  {shownProjects.map((project) => (
                    <ProjectCard
                      copy={copy}
                      key={project.id}
                      locale={locale}
                      numbers={numbers}
                      project={project}
                      roomy={roomy}
                    />
                  ))}
                </ul>
              )}
              {moreProjects > 0 ? (
                <p className="text-muted-foreground text-sm">
                  {interpolate(copy.projects.more, { count: numbers.format(moreProjects) })}
                </p>
              ) : null}
            </section>
          )}
        </div>

        {/* Side column: figures, unfinished forms and the person's last actions, each a card only when it has something. */}
        <aside className="*:bg-card flex min-w-0 flex-col gap-4 *:rounded-xl *:border *:p-4">
          {/* Spec 356, owner 12 Dec 2026: the AI helpers this person can use. Not drawn while the AI is off.
              Owner 16 Dec 2026: moved from the main column to the top of the side column. */}
          <AiHelpersRow locale={locale} />
          <Figures
            actions={actions}
            copy={copy}
            locale={locale}
            now={now}
            numbers={numbers}
            projects={projects}
            rows={rows}
          />
          <LeftOffPanel accountId={accountId} hideWhenEmpty locale={locale} />
          {actions.status === "unavailable" || actions.items.length > 0 ? (
            <LastActions actions={actions} copy={copy} locale={locale} />
          ) : null}
        </aside>
      </div>
    </PageFrame>
  );
}

/** Spec 366: the stores this person keeps, one press from Home. */
function KeptStores({ locale, stores }: { readonly locale: DashboardLocale; readonly stores: readonly HomeStore[] }) {
  const copy = stockCopy[locale];
  return (
    <section aria-labelledby="home-stores" className="flex min-w-0 flex-col gap-3">
      <h2 className="text-lg font-semibold" id="home-stores">
        {copy.title}
      </h2>
      <ul className="grid gap-4 sm:grid-cols-2">
        {stores.map((store) => (
          <li className="bg-card flex flex-col items-start gap-3 rounded-xl border p-4 sm:p-5" key={store.id}>
            <div>
              <p className="font-semibold">
                <bdi>{store.name}</bdi>
              </p>
              {store.place ? (
                <p className="text-muted-foreground text-sm">
                  <bdi>{store.place}</bdi>
                </p>
              ) : null}
            </div>
            <Link className={buttonVariants({ className: "min-h-11" })} href={store.href} prefetch={false}>
              {copy.openPage}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

const TILE_TONE = { danger: "text-destructive", warning: "text-warning" } as const;

/** One number tile: a small label over a large figure, the whole tile a link to where the figure comes from. */
function Tile({
  label,
  value,
  href,
  tone,
}: {
  readonly label: string;
  readonly value: string;
  readonly href: string;
  readonly tone?: keyof typeof TILE_TONE;
}) {
  return (
    <li>
      <Link
        className="bg-card hover:bg-muted/40 focus-visible:ring-ring/50 flex h-full flex-col gap-1 rounded-xl border p-4 transition-colors outline-none focus-visible:ring-3"
        href={href}
        prefetch={false}
      >
        <span className="text-muted-foreground text-[0.8125rem]">{label}</span>
        <span className={`text-2xl font-semibold tabular-nums ${tone ? TILE_TONE[tone] : ""}`}>{value}</span>
      </Link>
    </li>
  );
}

/** One project: its name, where it stands, and every part of it the person can open, one click away. */
function ProjectCard({
  project,
  copy,
  locale,
  numbers,
  roomy,
}: {
  readonly project: ProjectRow;
  readonly copy: Copy;
  readonly locale: DashboardLocale;
  readonly numbers: Intl.NumberFormat;
  readonly roomy: boolean;
}) {
  const href = project.href ?? `/dashboard/projects/${encodeURIComponent(project.id)}${project.query ?? ""}`;
  const parts = project.parts ?? [];
  return (
    <li className="bg-card flex min-w-0 flex-col gap-5 rounded-lg border p-5 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <h3 className={`min-w-0 font-semibold ${roomy ? "text-2xl leading-8" : "text-lg leading-7"}`} dir="auto">
          <Link className="underline-offset-4 hover:underline" href={href} prefetch={false}>
            {project.label}
          </Link>
        </h3>
        <Link
          className={buttonVariants({ variant: roomy ? "default" : "outline", className: "min-h-11 px-4" })}
          href={href}
          prefetch={false}
        >
          {copy.projects.open}
        </Link>
      </div>
      {project.profile ? (
        <FactsRow copy={copy.projects} facts={project.profile} locale={locale} numbers={numbers} />
      ) : null}
      {project.stage ? <StageBar copy={copy.projects} numbers={numbers} stage={project.stage} /> : null}
      {roomy && parts.length > 0 ? (
        <PartTiles
          copy={copy.projects}
          lines={statusLines(project.status ?? null, copy.projects.status, numbers)}
          parts={parts}
          projectLabel={project.label}
        />
      ) : (
        <>
          {project.status ? <StatusGrid copy={copy.projects.status} numbers={numbers} status={project.status} /> : null}
          {parts.length > 0 ? <PartLinks copy={copy.projects} parts={parts} projectLabel={project.label} /> : null}
        </>
      )}
    </li>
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
    <ul className="flex flex-col border-t">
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
      <h2 className="text-base font-semibold" id="home-actions">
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
              <li className="flex flex-col gap-0.5 border-b py-2 text-sm last:border-b-0" key={action.id}>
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
  // A figure with nothing to show is left out; with one project its card already says the stage.
  const showMix = total > 0;
  const showWeek = actions.status === "ready" && weekTotal > 0;
  const showStages = projects.length > 1;
  if (!showMix && !showWeek && !showStages) return null;

  return (
    <section aria-labelledby="home-figures" className="flex flex-col gap-6">
      <h2 className="sr-only" id="home-figures">
        {copy.figures.title}
      </h2>

      {showMix ? (
        <figure className="flex flex-col gap-3 border-t pt-4 first-of-type:border-t-0 first-of-type:pt-0">
          <figcaption className="text-muted-foreground text-[0.8125rem]">{copy.figures.mixTitle}</figcaption>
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
        </figure>
      ) : null}

      {showWeek ? (
        <figure className="flex flex-col gap-3 border-t pt-4 first-of-type:border-t-0 first-of-type:pt-0">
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

      {showStages ? (
        <figure className="flex flex-col gap-2 border-t pt-4 first-of-type:border-t-0 first-of-type:pt-0">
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
          {oneLanguage(facts.location, locale)}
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

type StatusCopy = Copy["projects"]["status"];

/** Where one project stands, in a few figures; a figure the viewer cannot read says so instead of showing zero. */
function StatusGrid({
  status,
  copy,
  numbers,
}: {
  readonly status: ProjectStatus;
  readonly copy: StatusCopy;
  readonly numbers: Intl.NumberFormat;
}) {
  const n = (value: number) => numbers.format(value);
  // With no active contract there is nothing to count yet; with one the viewer cannot read, say so.
  const contractFigure = (present: boolean) => {
    if (status.activeContracts === 0) return copy.noContract;
    return present ? null : copy.notVisible;
  };
  const cells: { id: string; label: string; value: string; note?: string | null; alert?: boolean }[] = [
    {
      id: "design",
      label: copy.design,
      value:
        status.design && status.design.approvedPercent !== null
          ? `${n(status.design.approvedPercent)}%`
          : copy.notVisible,
      note: status.design
        ? [
            status.design.awaitingCeo > 0
              ? interpolate(copy.awaitingCeo, { count: n(status.design.awaitingCeo) })
              : null,
            status.design.openComments > 0
              ? interpolate(copy.openComments, { count: n(status.design.openComments) })
              : null,
          ]
            .filter(Boolean)
            .join(" · ") || null
        : null,
      alert: Boolean(status.design && status.design.awaitingCeo > 0),
    },
    {
      id: "payments",
      label: copy.payments,
      value:
        contractFigure(status.payments !== null) ??
        (status.payments?.certificates ? n(status.payments.certificates) : copy.none),
      note:
        status.payments && status.payments.certificates > 0
          ? interpolate(copy.paidOf, { paid: n(status.payments.paid), total: n(status.payments.certificates) })
          : null,
    },
    {
      id: "ncrs",
      label: copy.ncrs,
      value: contractFigure(status.site !== null) ?? (status.site?.openNcrs ? n(status.site.openNcrs) : copy.none),
      note: status.site && status.site.lateNcrs > 0 ? interpolate(copy.late, { count: n(status.site.lateNcrs) }) : null,
      alert: Boolean(status.site && status.site.lateNcrs > 0),
    },
    {
      id: "rfis",
      label: copy.rfis,
      value:
        contractFigure(status.site?.openRfis != null) ?? (status.site?.openRfis ? n(status.site.openRfis) : copy.none),
    },
    {
      id: "risks",
      label: copy.risks,
      value:
        contractFigure(status.site?.openRisks != null) ??
        (status.site?.openRisks ? n(status.site.openRisks) : copy.none),
      note: status.site?.highRisks ? interpolate(copy.high, { count: n(status.site.highRisks) }) : null,
      alert: Boolean(status.site?.highRisks),
    },
    {
      id: "pass",
      label: copy.pass,
      value: status.firstTimePass !== null ? `${n(status.firstTimePass)}%` : "—",
      note: status.firstTimePass !== null ? copy.passNote : null,
    },
  ];
  return (
    <section aria-label={copy.title} className="border-t pt-4">
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
        {cells.map((cell) => (
          <div className="flex min-w-0 flex-col gap-0.5" key={cell.id}>
            <dt className="text-muted-foreground text-xs">{cell.label}</dt>
            <dd className="text-sm font-semibold tabular-nums">{cell.value}</dd>
            {cell.note ? (
              <dd className={cell.alert ? "text-destructive text-xs font-medium" : "text-muted-foreground text-xs"}>
                {cell.note}
              </dd>
            ) : null}
          </div>
        ))}
      </dl>
    </section>
  );
}

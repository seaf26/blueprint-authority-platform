import { type DashboardLocale, interpolate } from "@/lib/i18n/dashboard-locale";
import { formatProjectDateTime } from "@/lib/i18n/project-date";
import { roleHomeCopy } from "@/lib/i18n/role-home-copy";
import { myTenderEvaluations, myTenderOpenings, myTenderTechnicalReviews } from "@/server/auth/bff";

import type { HomeGroup, HomeItem } from "../role-home.mjs";
import { dueStatus, sortByDue } from "../role-home.mjs";

export const TIME_ZONE = "Africa/Cairo";
/** Per-project reads are capped so the home stays quick: the first projects only, in parallel. */
export const FAN_OUT_PROJECTS = 6;

export type HomeProject = { readonly id: string; readonly label: string };

export function whenText(value: string | null | undefined, locale: DashboardLocale) {
  return value ? formatProjectDateTime(value, locale, TIME_ZONE) : "—";
}

/** Runs one per-project read for each project. A project the account cannot see (inaccessible) adds nothing; only a failed read marks the group unavailable. */
export async function perProjectGroup<R extends { status: string }>(
  projects: readonly HomeProject[],
  read: (project: HomeProject) => Promise<R>,
  toItems: (project: HomeProject, result: Extract<R, { status: "ready" }>) => HomeItem[],
  head: { id: string; title: string },
): Promise<HomeGroup> {
  const results = await Promise.all(
    projects.slice(0, FAN_OUT_PROJECTS).map(async (project) => ({ project, result: await read(project) })),
  );
  const items = results.flatMap(({ project, result }) =>
    result.status === "ready" ? toItems(project, result as Extract<R, { status: "ready" }>) : [],
  );
  const failed = results.some(({ result }) => result.status === "unavailable");
  return { ...head, items: sortByDue(items), unavailable: failed && items.length === 0 };
}

type TenderListResult = Awaited<ReturnType<typeof myTenderEvaluations>>;

function tenderGroup(
  head: { id: string; title: string },
  contextTemplate: string,
  result: TenderListResult,
  hrefFor: (tenderId: string) => string,
  locale: DashboardLocale,
  now: number,
): HomeGroup {
  if (result.status !== "ready") return { ...head, items: [], unavailable: result.status !== "denied" };
  return {
    ...head,
    items: sortByDue(
      result.tenders.map((tender) => ({
        id: tender.tenderId,
        title: tender.packageNumber,
        context: interpolate(contextTemplate, { date: whenText(tender.initialDeadline, locale) }),
        href: hrefFor(tender.tenderId),
        status: dueStatus(tender.initialDeadline, now),
        due: tender.initialDeadline ?? null,
      })),
    ),
  };
}

/** Evaluations and technical reviews the person sits on, read in one call each. */
export async function loadEvaluatorGroups(handle: string, locale: DashboardLocale, now: number): Promise<HomeGroup[]> {
  const copy = roleHomeCopy[locale].groups;
  const [evaluations, technical] = await Promise.all([myTenderEvaluations(handle), myTenderTechnicalReviews(handle)]);
  return [
    tenderGroup(
      { id: "evaluations", title: copy.evaluations.title },
      copy.evaluations.context,
      evaluations.status === "ready"
        ? { ...evaluations, tenders: evaluations.tenders.filter((tender) => tender.pendingCount !== 0) }
        : evaluations,
      // The evaluator's own review page, as the Prequalification review list opens it (not the bidder's page).
      (id) => `/dashboard/tenders/${encodeURIComponent(id)}/evaluation`,
      locale,
      now,
    ),
    tenderGroup(
      { id: "technical-reviews", title: copy.technicalReviews.title },
      copy.technicalReviews.context,
      technical,
      (id) => `/dashboard/tenders/${encodeURIComponent(id)}/evaluation/technical`,
      locale,
      now,
    ),
  ];
}

export async function loadOpeningsGroup(handle: string, locale: DashboardLocale, now: number): Promise<HomeGroup> {
  const copy = roleHomeCopy[locale].groups.openings;
  const result = await myTenderOpenings(handle);
  if (result.status !== "ready")
    return { id: "openings", title: copy.title, items: [], unavailable: result.status !== "denied" };
  return {
    id: "openings",
    title: copy.title,
    items: sortByDue(
      result.openings.map((opening) => ({
        id: opening.tenderId,
        title: opening.packageNumber,
        context: interpolate(copy.context, { date: whenText(opening.openingAt, locale) }),
        href: `/dashboard/tenders/${encodeURIComponent(opening.tenderId)}/opening`,
        status: dueStatus(opening.openingAt, now),
        due: opening.openingAt,
      })),
    ),
  };
}

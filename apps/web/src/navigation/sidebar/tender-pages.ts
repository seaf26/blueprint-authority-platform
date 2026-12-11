import { type DashboardLocale, dashboardMessages } from "@/lib/i18n/dashboard-locale";

import type { ProjectRoutePage } from "./project-route";

/**
 * The pages of one tender (owner request 11 Dec 2026, UX plan step 3: "a single tender gets its own menu"). Each page
 * names the API read that decides whether this person may open it; the menu lists only the pages whose read succeeds,
 * so nothing is shown that the server would refuse.
 */
export const TENDER_PAGE_IDS = [
  "status",
  "documents",
  "addenda",
  "questions",
  "prequalification",
  "evaluation",
  "technical",
  "configure",
  "opening",
  "openingSession",
  "awardReport",
  "letterOfAward",
] as const;

export type TenderPageId = (typeof TENDER_PAGE_IDS)[number];

/** The address under /dashboard/tenders/{id}/ and the API read that proves access. */
export const TENDER_PAGES: Record<TenderPageId, { path: string; read: string }> = {
  status: { path: "status", read: "status" },
  documents: { path: "documents", read: "documents" },
  addenda: { path: "addenda", read: "addenda/workspace" },
  questions: { path: "questions", read: "prequalification/questions" },
  prequalification: { path: "prequalification", read: "prequalification" },
  evaluation: { path: "evaluation", read: "prequalification/evaluation" },
  technical: { path: "evaluation/technical", read: "technical-review" },
  configure: { path: "evaluation/configure", read: "evaluation-configuration" },
  opening: { path: "opening", read: "opening" },
  openingSession: { path: "opening-session", read: "opening-session" },
  // The award report is built from the opening session's record.
  awardReport: { path: "award-report", read: "opening-session" },
  letterOfAward: { path: "letter-of-award", read: "letter-of-award" },
};

const TENDER_PATH = /^\/dashboard\/tenders\/([0-9a-fA-F-]{36})(?:\/|$)/;

export function tenderIdFromPath(pathname: string): string | undefined {
  return TENDER_PATH.exec(pathname)?.[1];
}

export function tenderPagesFor(
  locale: DashboardLocale,
  tenderId: string,
  projectId: string,
  readable: readonly string[],
): ProjectRoutePage[] {
  const titles = dashboardMessages[locale].nav.tenderPages;
  const base = `/dashboard/tenders/${encodeURIComponent(tenderId)}`;
  const query = `?projectId=${encodeURIComponent(projectId)}`;
  return TENDER_PAGE_IDS.filter((id) => readable.includes(id)).map((id) => ({
    id: `tender-${id}`,
    title: titles[id],
    url: `${base}/${TENDER_PAGES[id].path}${query}`,
  }));
}

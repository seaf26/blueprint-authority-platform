import { type DashboardLocale, interpolate } from "@/lib/i18n/dashboard-locale";
import { roleHomeCopy } from "@/lib/i18n/role-home-copy";
import { myTenderClarificationsToAnswer } from "@/server/auth/bff";

import type { HomeGroup } from "../role-home.mjs";
import { loadDesignCommentGroup, loadDesignReceiptGroup, loadDesignReviewGroup } from "./load-design";
import { type HomeProject, loadEvaluatorGroups, whenText } from "./load-shared";

/** Drawing comments, design transmittals to review and to receive, plus tender reviews assigned to this consultant. */
export async function loadConsultantGroups(
  handle: string,
  locale: DashboardLocale,
  now: number,
  projects: readonly HomeProject[],
): Promise<HomeGroup[]> {
  const [reviews, receipts, comments, questions, evaluator] = await Promise.all([
    loadDesignReviewGroup(handle, locale, now, projects),
    loadDesignReceiptGroup(handle, locale, projects),
    loadDesignCommentGroup(handle, locale, projects),
    loadBidderQuestionsGroup(handle, locale),
    loadEvaluatorGroups(handle, locale, now),
  ]);
  return [comments, reviews, receipts, questions, ...evaluator];
}

/** Bidder questions waiting for the project director's answer; one row per tender, opening its question list. */
async function loadBidderQuestionsGroup(handle: string, locale: DashboardLocale): Promise<HomeGroup> {
  const copy = roleHomeCopy[locale].groups.bidderQuestions;
  const head = { id: "bidder-questions", title: copy.title };
  const result = await myTenderClarificationsToAnswer(handle);
  if (result.status !== "ready") return { ...head, items: [], unavailable: result.status !== "denied" };
  return {
    ...head,
    items: result.tenders
      .filter((tender) => tender.waiting > 0)
      .map((tender) => ({
        id: tender.tenderId,
        title: interpolate(copy.item, { tender: tender.packageNumber }),
        context: interpolate(copy.context, {
          count: String(tender.waiting),
          date: whenText(tender.oldestWaitingAt, locale),
        }),
        href: `/dashboard/tenders/${encodeURIComponent(tender.tenderId)}/documents?projectId=${encodeURIComponent(tender.projectId)}#clarifications`,
        status: "pending" as const,
        due: null,
      })),
  };
}

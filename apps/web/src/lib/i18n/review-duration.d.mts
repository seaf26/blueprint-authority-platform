import type { DashboardLocale } from "./dashboard-locale";

export type ReviewDuration = { value: string; overdue: boolean; dueNow: boolean; lessThanMinute: boolean };

export function formatReviewDuration(value: string | null, locale: DashboardLocale, nowTimestamp: number): ReviewDuration | null;

import type { StatusKey } from "@/components/app/status-badge";

export type HomeKind = "owner" | "consultant" | "contractor" | "portfolio";

export type HomeItem = {
  readonly id: string;
  readonly title: string;
  readonly context?: string;
  readonly href: string;
  readonly status?: StatusKey;
  readonly due?: string | null;
};

export type HomeGroup = {
  readonly id: string;
  readonly title: string;
  readonly items: readonly HomeItem[];
  /** Set when the account could not read this group, so the screen says so instead of showing nothing. */
  readonly unavailable?: boolean;
};

export function homeKindFor(companyTypes: readonly string[] | null | undefined): HomeKind;
export function capItems<T>(items: readonly T[] | null | undefined, max: number): { shown: T[]; more: number };
export function dueStatus(due: string | null | undefined, now: number): "overdue" | "at-risk" | "pending";
export function homeCounts(groups: readonly { items: readonly HomeItem[] }[], projectCount: number): { waiting: number; late: number; projects: number };
export function sortByDue<T extends { due?: string | null }>(items: readonly T[]): T[];

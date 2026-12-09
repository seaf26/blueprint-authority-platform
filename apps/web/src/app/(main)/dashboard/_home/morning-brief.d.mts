import type { HomeGroup, HomeItem } from "../role-home.mjs";

export type WaitingRow = HomeItem & { kind: string; groupId: string };
export declare function waitingRows(groups: readonly HomeGroup[]): WaitingRow[];
export declare function briefFacts(groups: readonly HomeGroup[]): {
  firstLate: WaitingRow | null;
  lateCount: number;
  firstSoon: WaitingRow | null;
  soonCount: number;
  total: number;
  someUnavailable: boolean;
};
export declare function statusMix(
  rows: readonly WaitingRow[],
): { status: "overdue" | "at-risk" | "in-review" | "pending"; count: number }[];
export declare function actionsPerDay(
  actions: readonly { occurredAt: string }[],
  now: number,
  timeZone: string,
  days?: number,
): { day: string; count: number }[];
export declare function mergeActions<T extends { id: string; occurredAt: string }>(
  lists: readonly (readonly T[])[],
  limit: number,
): T[];
export declare function stageCounts<S extends string>(
  projects: readonly { stage?: S | null }[],
  order: readonly S[],
): { stages: { stage: S; count: number }[]; unknown: number };

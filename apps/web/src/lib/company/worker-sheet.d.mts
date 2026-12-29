import type { OutboxItem } from "@/lib/offline/outbox.mjs";

type Stamped = { savedOnPhoneAt: string | null; recordVersion: number };
export type TickEntry = Stamped & { workerId: string; came: boolean };
export type CountEntry = Stamped & { subcontractorId: string; tradeId: string; headcount: number };
export type SheetEntries = { ticks: TickEntry[]; counts: CountEntry[] };
export type CountLine = { subcontractorId: string; tradeId: string; headcount: number };
export type SheetDraft = { ticks: Record<string, boolean>; counts: CountLine[] };
export type TradeNames = { nameAr: string | null; nameEn: string | null };
export type Headcount = {
  day: string;
  state: "none" | "waiting" | "approved";
  total: number | null;
  trades: (TradeNames & { count: number })[];
};
/** One row of "Workers on site" in the daily report. */
type WorkerRow = { trade: string | null; count: number | null; notes: string | null };
type Versions = {
  workers: readonly { id: string; recordVersion: number }[];
  counts: readonly (CountLine & { recordVersion: number })[];
};

export function sheetEntries(sheet: Versions, draft: SheetDraft): SheetEntries;
export function nobodyCame(sheet: Versions): SheetEntries;
export function mergeSheets(waiting: SheetEntries, next: SheetEntries): SheetEntries;
export function stampSheet(sheet: SheetEntries, now: Date): SheetEntries;
export function waitingSheet(items: readonly OutboxItem[], url: string): SheetEntries;
export function tradeTotals(
  trades: readonly { id: string }[],
  cameTradeIds: readonly string[],
  counts: readonly CountLine[],
): { tradeId: string; own: number; subcontractors: number }[];
export function bothNames(trade: TradeNames): string;
export function reportFill(
  headcount: Headcount | null,
  current: { labourCount: string; workers: readonly WorkerRow[] },
  replace?: boolean,
): { labourCount?: string; workers?: WorkerRow[] } | null;

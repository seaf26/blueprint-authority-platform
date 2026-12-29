import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { announceOutbox, outboxStore, phoneIsOffline, queueOutboxItem } from "@/lib/offline/client";
import { createItem } from "@/lib/offline/outbox.mjs";

import { type SendResult, sendPeople } from "./people";
import {
  type CountLine,
  mergeSheets,
  type SheetEntries,
  stampSheet,
  type TradeNames,
  waitingSheet,
} from "./worker-sheet.mjs";

/** Spec 373: a contractor's daily-paid workers. The shapes follow contracts/openapi/company-workers.yaml. */
export type Trade = TradeNames & { id: string };
export type Subcontractor = { id: string; name: string };

export type WorkersPlace = {
  id: string;
  label: string;
  canTick: boolean;
  canApprove: boolean;
  canList: boolean;
  seesWages: boolean;
  workers: number;
  startedToday: boolean;
  waitingDays: string[];
  returnedDays: string[];
};

export type WorkersOverview = {
  today: string;
  firstDay: string;
  canManage: boolean;
  isHr: boolean;
  seesRates: boolean;
  canDecideRates: boolean;
  waitingRates: number;
  places: WorkersPlace[];
  trades: Trade[];
  subcontractors: Subcontractor[];
};

export type SheetWorker = {
  id: string;
  name: string;
  tradeId: string;
  isListed: boolean;
  came: boolean;
  recordVersion: number;
  elsewhere: { label: string | null }[];
  hasPhone?: boolean;
  hasIdNumber?: boolean;
};

export type WorkersDay = {
  place: { id: string; label: string };
  day: string;
  today: string;
  state: "none" | "open" | "returned" | "approved";
  recordVersion: number;
  note: string | null;
  approvedAt: string | null;
  approvedBy: string | null;
  canTick: boolean;
  canList: boolean;
  canApprove: boolean;
  youTicked: boolean;
  canReopen: boolean;
  workers: SheetWorker[];
  counts: (CountLine & { recordVersion: number })[];
  wages?: { total: number; trades: { tradeId: string; workers: number; rate: number | null; amount: number | null }[] };
  history?: {
    id: string;
    action: "saved" | "approved" | "sent-back" | "reopened";
    by: string | null;
    at: string;
    reason: string | null;
    changes: number | null;
  }[];
};

export type WorkerRecord = {
  id: string;
  name: string;
  tradeId: string;
  phone: string | null;
  hasIdNumber: boolean;
  recordVersion: number;
  canOpenNumber: boolean;
  sites: string[];
  history?: { id: string; action: string; by: string | null; at: string; fields: string[] }[];
};

export type FoundWorker = { id: string; name: string; tradeId: string; isHere: boolean };

export type WorkersWeek = {
  place: { id: string; label: string } | null;
  days: { day: string; state: "none" | "waiting" | "approved" }[];
  today: string;
  workers: {
    id: string;
    name: string;
    tradeId: string;
    days: { state: "none" | "waiting" | "approved"; twoSites: boolean }[];
    approvedDays: number;
    waitingDays: number;
    amount?: number;
    missingRate?: boolean;
  }[];
  trades: { tradeId: string; days: number[] }[];
  subcontractors: { name: string; tradeId: string; days: number[] }[];
  wages?: { total: number };
};

export type TradeRate = {
  id: string;
  amount: number;
  from: string;
  state: "waiting" | "approved" | "refused" | "replaced";
  suggestedBy: string | null;
  suggestedAt: string;
  decidedBy: string | null;
  decidedAt: string | null;
  recordVersion: number;
};

export type WorkersRates = {
  today: string;
  canDecide: boolean;
  trades: (Trade & { today: number | null; rates: TradeRate[] })[];
  library: { name: string; amount: number }[];
};

export const WORKERS_API = "/api/company/workers";
export const WORKERS_PAGE = "/dashboard/company/workers";
export const placeUrl = (placeId: string) => `${WORKERS_API}/places/${placeId}`;
export const workersDayUrl = (placeId: string, day: string) => `${placeUrl(placeId)}/days/${day}`;
export const workersDayPage = (placeId: string, day: string) => `${WORKERS_PAGE}?place=${placeId}&day=${day}`;
export const workersWeekPage = (placeId: string, day: string) => `${WORKERS_PAGE}/week?place=${placeId}&day=${day}`;

/** The reader's language wins; a trade the company named in one language shows that one. */
export const tradeName = (trades: readonly Trade[], id: string, locale: DashboardLocale): string => {
  const trade = trades.find((entry) => entry.id === id);
  return (locale === "ar" ? (trade?.nameAr ?? trade?.nameEn) : (trade?.nameEn ?? trade?.nameAr)) ?? "";
};

export const moneyText = (amount: number, locale: DashboardLocale): string =>
  new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-EG", {
    style: "currency",
    currency: "EGP",
    minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
  }).format(amount);

const EMPTY: SheetEntries = { ticks: [], counts: [] };

/** What of this day is still on the phone, waiting for signal. */
export async function keptSheet(url: string): Promise<{ entries: SheetEntries; ids: string[] }> {
  try {
    const items = (await outboxStore()?.all()) ?? [];
    const mine = items.filter(
      (item) => item.kind === "workers" && item.status !== "refused" && item.steps[0]?.url === url,
    );
    return { entries: waitingSheet(mine, url), ids: mine.map((item) => item.id) };
  } catch {
    return { entries: EMPTY, ids: [] };
  }
}

async function forgetKept(ids: string[]) {
  const store = outboxStore();
  if (!store || ids.length === 0) return;
  for (const id of ids) await store.delete(id).catch(() => undefined);
  announceOutbox();
}

/**
 * Saves a sheet together with whatever the phone still holds for the same day, so an older save can never arrive after
 * a newer one. With no signal it waits on the phone: ids, ticks and numbers, and `label` (the day), never a name.
 */
export async function saveSheet(
  placeId: string,
  day: string,
  entries: SheetEntries,
  label: string,
): Promise<SendResult<WorkersDay> | { ok: "kept" }> {
  const url = `${workersDayUrl(placeId, day)}/ticks`;
  const kept = await keptSheet(url);
  const sheet = mergeSheets(kept.entries, entries);
  if (!phoneIsOffline()) {
    const sent = await sendPeople<WorkersDay>(url, "PUT", { ...sheet });
    if (sent.ok) await forgetKept(kept.ids);
    if (sent.ok || sent.status !== 0) return sent;
  }
  const now = new Date();
  const item = createItem({
    id: crypto.randomUUID(),
    kind: "workers",
    contractId: null,
    label,
    now,
    steps: [{ url, method: "PUT", json: { ...stampSheet(sheet, now) } }],
  });
  if (!(await queueOutboxItem(item))) return { ok: false, status: 0, code: "NOT_KEPT" };
  await forgetKept(kept.ids);
  return { ok: "kept" };
}

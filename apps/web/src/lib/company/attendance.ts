import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { announceOutbox, outboxStore, phoneIsOffline, queueOutboxItem } from "@/lib/offline/client";
import { createItem } from "@/lib/offline/outbox.mjs";

import { type MarkEntry, type MarkStatus, mergeEntries, stampSaved, waitingEntries } from "./attendance-marks.mjs";
import { type PersonName, type SendResult, sendPeople } from "./people";

/** Spec 371: attendance of a company's own people. The shapes follow contracts/openapi/company-attendance.yaml. */
export type Mark = {
  id: string;
  status: MarkStatus;
  cameAt: string | null;
  leftAt: string | null;
  source: "roll-call" | "self" | "machine" | "correction" | "leave";
  by: string | null;
  savedOnPhoneAt: string | null;
  receivedAt: string;
  reasonGiven: boolean;
  reason: string | null;
  recordVersion: number;
  earlier: {
    status: MarkStatus | null;
    cameAt: string | null;
    leftAt: string | null;
    by: string | null;
    at: string;
    reason: string | null;
  }[];
};

export type AttendancePlace = { id: string; label: string | null; canClose: boolean; waitingDays: string[] };

export type AttendanceOverview = {
  today: string;
  firstDay: string;
  canManage: boolean;
  me: { personId: string; mark: Mark | null; onLeave: boolean; canPress: boolean } | null;
  places: AttendancePlace[];
};

export type AttendancePerson = PersonName & {
  hasSignIn: boolean;
  safetyEnded: boolean;
  mark: Mark | null;
  onLeave: boolean;
  /** Agreed overtime that day (spec 378), counted from the leaving time. */
  overtime: { kind: "before" | "after" | "rest" | "holiday"; from: string; to: string }[];
};

export type AttendanceDay = {
  place: { id: string; label: string | null };
  day: string;
  today: string;
  state: "open" | "closed";
  recordVersion: number;
  closedAt: string | null;
  closedBy: string | null;
  canMark: boolean;
  canClose: boolean;
  canCorrect: boolean;
  people: AttendancePerson[];
};

export type AttendanceMonth = {
  person: PersonName;
  month: string;
  today: string;
  canManage: boolean;
  isMe: boolean;
  days: { day: string; place: { id: string; label: string | null }; closed: boolean; mark: Mark }[];
  /** Approved leave that touches this month (spec 377). */
  leave: { first: string; last: string }[];
};

export const dayUrl = (placeId: string, day: string) => `/api/company/attendance/places/${placeId}/days/${day}`;
export const dayPage = (placeId: string, day: string) => `/dashboard/company/attendance?place=${placeId}&day=${day}`;

/** 07:55 in the reader's digits. */
export const clockText = (time: string, locale: DashboardLocale): string =>
  locale === "ar" ? time.replace(/\d/g, (digit) => String.fromCharCode(0x0660 + Number(digit))) : time;

/** Marks of this day still on the phone, waiting for signal. */
export async function keptMarks(url: string): Promise<{ entries: MarkEntry[]; ids: string[] }> {
  try {
    const items = (await outboxStore()?.all()) ?? [];
    const mine = items.filter(
      (item) => item.kind === "attendance" && item.status !== "refused" && item.steps[0]?.url === url,
    );
    return { entries: waitingEntries(mine, url), ids: mine.map((item) => item.id) };
  } catch {
    return { entries: [], ids: [] };
  }
}

async function forgetKept(ids: string[]) {
  const store = outboxStore();
  if (!store || ids.length === 0) return;
  for (const id of ids) await store.delete(id).catch(() => undefined);
  announceOutbox();
}

export type RollCallResult = SendResult<AttendanceDay> | { ok: "kept" };

/**
 * Saves a roll call together with whatever the phone still holds for the same day, so an older save can never arrive
 * after a newer one. With no signal it waits on the phone: ids, marks and times, and `label` (the day), never a name.
 */
export async function saveRollCall(
  placeId: string,
  day: string,
  entries: MarkEntry[],
  label: string,
): Promise<RollCallResult> {
  const url = `${dayUrl(placeId, day)}/marks`;
  const kept = await keptMarks(url);
  const marks = mergeEntries(kept.entries, entries);
  if (!phoneIsOffline()) {
    const sent = await sendPeople<AttendanceDay>(url, "PUT", { marks });
    if (sent.ok) await forgetKept(kept.ids);
    if (sent.ok || sent.status !== 0) return sent;
  }
  const now = new Date();
  const item = createItem({
    id: crypto.randomUUID(),
    kind: "attendance",
    contractId: null,
    label,
    now,
    steps: [{ url, method: "PUT", json: { marks: stampSaved(marks, now) } }],
  });
  if (!(await queueOutboxItem(item))) return { ok: false, status: 0, code: "NOT_KEPT" };
  await forgetKept(kept.ids);
  return { ok: "kept" };
}

import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

import type { PersonName } from "./people";

/** Spec 378: overtime of a company's own people. The shapes follow contracts/openapi/company-overtime.yaml. */
export type OvertimeState = "waiting" | "agreed" | "refused" | "withdrawn" | "called-off";
/** What the reader is told: an agreed entry is still to come, misses a time, has extra time, or is counted. */
export type OvertimeStage = OvertimeState | "missing" | "extra" | "counted";
export const OVERTIME_KINDS = ["after", "before", "rest", "holiday"] as const;
export type OvertimeKind = (typeof OVERTIME_KINDS)[number];
export type PerPeriod<T> = { day: T; month: T; year: T };

/** All in minutes, worked out from the agreed times and the attendance of that day. */
export type OvertimeHours = {
  status: "planned" | "no-mark" | "no-leaving-time" | "done";
  agreed: number;
  counted: number;
  countedNight: number;
  extra: number;
  extraNight: number;
  extraState: "waiting" | "accepted" | "refused" | null;
  total: number;
  totalNight: number;
};

export type OvertimeEntry = {
  id: string;
  state: OvertimeState;
  day: string;
  kind: OvertimeKind;
  from: string;
  to: string;
  /** Agreed before it started; null while nobody agreed. */
  agreedBefore: boolean | null;
  overLimit: boolean;
  hours: OvertimeHours;
};

export type OvertimeBrief = OvertimeEntry & {
  person: PersonName;
  askedFrom: string;
  askedTo: string;
  reason: string;
  askedAt: string;
  /** Null when the person asked. */
  enteredBy: string | null;
  agreedBy: string | null;
  agreedAt: string | null;
  closedBy: string | null;
  closedAt: string | null;
  extraBy: string | null;
  extraAt: string | null;
  answer: string | null;
  attendance: { status: "present" | "absent" | "leave"; cameAt: string | null; leftAt: string | null } | null;
  recordVersion: number;
};

export type OvertimeStep = {
  id: string;
  action: string;
  by: string | null;
  at: string;
  details: Record<string, unknown> | null;
  reason: string | null;
};

export type OvertimeRequest = OvertimeBrief & {
  isMe: boolean;
  /** Has not started yet. */
  isAhead: boolean;
  monthChecked: boolean;
  /** Where the person is marked (the project, or "office"), for their manager only. */
  place: string | null;
  /** The person's month of attendance is open to HR and to the person. */
  readsAttendance: boolean;
  waitsFor: string[];
  mayAgree: boolean;
  mayAnswerExtra: boolean;
  mayWithdraw: boolean;
  mayCallOff: boolean;
  maySendBack: boolean;
  /** Minutes this person already has, without this request. */
  used: PerPeriod<number>;
  most: PerPeriod<number | null>;
  history: OvertimeStep[];
};

export type OvertimeOverview = {
  today: string;
  firstDay: string;
  lastDay: string;
  thisMonth: string;
  hasRules: boolean;
  rulesWait: boolean;
  /** The HR Officer and the directors: months and rules are theirs to read. */
  readsAll: boolean;
  me: { personId: string; managers: string[]; requests: OvertimeBrief[] } | null;
  team: PersonName[];
  toAgree: OvertimeBrief[];
  toAnswer: OvertimeBrief[];
  toComplete: OvertimeBrief[];
  coming: OvertimeBrief[];
  toCheck: { month: string; ready: number; waiting: number }[];
};

export type OvertimeAsked = { written: string[]; skipped: (PersonName & { why: string })[] };

/** Rates are a percentage of a normal hour, limits are minutes. All of it is the company's own. */
export type OvertimeRulesInput = {
  fromMonth: string;
  nightFrom: string | null;
  nightTo: string | null;
  dayRate: number | null;
  nightRate: number | null;
  restRate: number | null;
  holidayRate: number | null;
  mostDay: number | null;
  mostMonth: number | null;
  mostYear: number | null;
  extraFrom: number;
};

export type OvertimeRulesEntry = OvertimeRulesInput & {
  id: string;
  state: "waiting" | "confirmed" | "refused" | "replaced";
  enteredBy: string | null;
  enteredAt: string;
  decidedBy: string | null;
  decidedAt: string | null;
  mayDecide: boolean;
  recordVersion: number;
};

export type OvertimeRules = {
  thisMonth: string;
  canEnter: boolean;
  canDecide: boolean;
  hasDirector: boolean;
  inForceId: string | null;
  entries: OvertimeRulesEntry[];
};

export const TOTAL_KINDS = ["day", "night", "rest", "restNight", "holiday", "holidayNight"] as const;
export type OvertimeTotals = Record<(typeof TOTAL_KINDS)[number] | "total", number>;

export type OvertimeMonthLine = {
  person: PersonName;
  totals: OvertimeTotals;
  /** Entries that still wait for an answer or an attendance time. */
  waiting: number;
  passesMost: boolean;
  check: { by: string | null; at: string; total: number; hasChanged: boolean } | null;
  mayCheck: boolean;
  mayReopen: boolean;
  recordVersion: number;
};
type MonthFacts = { month: string; thisMonth: string; hasEnded: boolean; countsNight: boolean; most: number | null };
export type OvertimeMonth = MonthFacts & { people: OvertimeMonthLine[] };
export type OvertimePersonMonth = MonthFacts &
  OvertimeMonthLine & { isMe: boolean; days: OvertimeEntry[]; history: OvertimeStep[] };

export const OVERTIME_API = "/api/company/overtime";
export const OVERTIME_PAGE = "/dashboard/company/overtime";
export const overtimeRequestPage = (id: string) => `${OVERTIME_PAGE}/requests/${id}`;
export const overtimeRequestUrl = (id: string) => `${OVERTIME_API}/requests/${id}`;
export const overtimeMonthPage = (month: string) => `${OVERTIME_PAGE}/months/${month}`;
export const overtimePersonPage = (month: string, personId: string) => `${overtimeMonthPage(month)}/people/${personId}`;

/** "December 2026", in the reader's language. */
export const monthText = (month: string, locale: DashboardLocale): string =>
  new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${month}-01T00:00:00Z`));

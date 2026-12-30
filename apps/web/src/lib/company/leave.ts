import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

import type { PersonName } from "./people";

/** Spec 377: leave of a company's own people. The shapes follow contracts/openapi/company-leave.yaml. */
export type LeaveState = "waiting" | "agreed" | "approved" | "refused" | "withdrawn" | "cancelled";
type TwoNames = { nameAr: string | null; nameEn: string | null };

/** `left` is null while HR has not entered the days, and for a type without a yearly amount. */
export type LeaveBalance = TwoNames & {
  typeId: string;
  hasAmount: boolean;
  isOffered: boolean;
  asksPaper: boolean;
  uncountedWeekdays: number[];
  yearDays: number | null;
  added: number;
  taken: number;
  waiting: number;
  left: number | null;
};

/** The type, reason, answer and paper are null for a manager: only HR and the person receive them. */
export type LeaveBrief = {
  id: string;
  state: LeaveState;
  person: PersonName;
  firstDay: string;
  lastDay: string;
  askedLastDay: string;
  days: number;
  type: (TwoNames & { id: string; asksPaper: boolean }) | null;
  cover: (TwoNames & { id: string }) | null;
  askedAt: string;
  enteredBy: string | null;
  agreedBy: string | null;
  agreedAt: string | null;
  confirmedBy: string | null;
  confirmedAt: string | null;
  closedBy: string | null;
  closedAt: string | null;
  answer: string | null;
  reason: string | null;
  paper: { name: string; mediaType: string } | null;
  recordVersion: number;
};

export type LeaveTask = { id: string; number: number; title: string; dueDate: string; project: string | null };

export type LeaveRequest = LeaveBrief & {
  today: string;
  isMe: boolean;
  waitsFor: string[];
  mayAgree: boolean;
  mayConfirm: boolean;
  mayRefuse: boolean;
  mayWithdraw: boolean;
  mayCancel: boolean;
  mayEndEarly: boolean;
  mayAddPaper: boolean;
  mayRemovePaper: boolean;
  tasks: LeaveTask[] | null;
  colleagues: PersonName[];
  countedDays: number | null;
  balance: LeaveBalance | null;
  otherMarks: { day: string; status: "present" | "absent" | "leave" }[];
  history: {
    id: string;
    action: string;
    by: string | null;
    at: string;
    details: Record<string, unknown> | null;
    reason: string | null;
  }[];
};

export type LeaveYear = { year: number; types: LeaveBalance[] };

export type LeaveOverview = {
  today: string;
  earliest: string;
  isHr: boolean;
  isDirector: boolean;
  handlesDays: boolean;
  typesWaiting: number;
  me: { personId: string; managers: string[]; years: LeaveYear[]; requests: LeaveBrief[] } | null;
  colleagues: PersonName[];
  toAgree: LeaveBrief[];
  toConfirm: LeaveBrief[];
  agreed: LeaveBrief[];
  away: LeaveBrief[];
  covering: { id: string; person: PersonName; firstDay: string; lastDay: string; tasks: LeaveTask[] }[];
};

export type LeaveTypeInput = TwoNames & {
  daysPerYear: number | null;
  uncountedWeekdays: number[];
  asksPaper: boolean;
  isOffered: boolean;
  fromYear: number;
};

export type LeaveTypeEntry = LeaveTypeInput & {
  id: string;
  state: "waiting" | "confirmed" | "refused" | "replaced";
  enteredBy: string | null;
  enteredAt: string;
  decidedBy: string | null;
  decidedAt: string | null;
  mayDecide: boolean;
  recordVersion: number;
};

export type LeaveTypes = {
  thisYear: number;
  canEnter: boolean;
  canDecide: boolean;
  hasDirector: boolean;
  types: { id: string; inForceId: string | null; entries: LeaveTypeEntry[] }[];
};

export type LeavePeople = {
  year: number;
  thisYear: number;
  isHr: boolean;
  people: (PersonName & { types: LeaveBalance[] })[];
};

export type LeavePerson = {
  year: number;
  thisYear: number;
  person: PersonName & { startedOn: string | null; leftOn: string | null };
  mayChange: boolean;
  mayChooseManager: boolean;
  managerId: string | null;
  managers: string[];
  choices: PersonName[];
  types: (LeaveBalance & {
    lines: { id: string; kind: "set" | "add"; days: number; reason: string; by: string | null; at: string }[];
  })[];
};

export const LEAVE_API = "/api/company/leave";
export const LEAVE_PAGE = "/dashboard/company/leave";
export const requestPage = (id: string) => `${LEAVE_PAGE}/requests/${id}`;
export const requestUrl = (id: string) => `${LEAVE_API}/requests/${id}`;
export const leavePeoplePage = (year: number) => `${LEAVE_PAGE}/people?year=${year}`;
export const leavePersonPage = (id: string, year: number) => `${LEAVE_PAGE}/people/${id}?year=${year}`;

/** The reader's language wins; what the company named in one language shows that one. */
export const nameOf = (item: TwoNames, locale: DashboardLocale): string =>
  (locale === "ar" ? (item.nameAr ?? item.nameEn) : (item.nameEn ?? item.nameAr)) ?? "";

/** 2026, without a thousands mark, in the reader's digits. */
export const yearText = (year: number, locale: DashboardLocale): string =>
  new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-US", { useGrouping: false }).format(year);

/** Sunday first, as the days are numbered. */
export const weekdayNames = (locale: DashboardLocale): string[] => {
  const name = new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", { weekday: "long", timeZone: "UTC" });
  // 4 January 2026 is a Sunday.
  return [0, 1, 2, 3, 4, 5, 6].map((day) => name.format(new Date(Date.UTC(2026, 0, 4 + day))));
};

import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { csrfToken } from "@/lib/onboarding-client";

export { paperKindName, paperName } from "./paper-names.mjs";

/** Spec 368: a company's own people and their papers. The shapes follow contracts/openapi/company-people.yaml. */
export type PersonName = {
  id: string;
  nameAr: string | null;
  nameEn: string | null;
  jobAr: string | null;
  jobEn: string | null;
};

/** Names and jobs for everyone; the rest is sent to the HR Officer only, except safetyEnded (Site Manager). */
export type PersonLine = PersonName & {
  projectLabel?: string | null;
  startedOn?: string | null;
  leftOn?: string | null;
  hasLeft?: boolean;
  hasSignIn?: boolean;
  endedPapers?: number;
  endingPapers?: number;
  openCorrections?: number;
  safetyEnded?: boolean;
};

export type Choice = { id: string; label: string };

export type PeopleData = {
  enabled: boolean;
  canSwitch: boolean;
  canManage: boolean;
  settingsVersion: number;
  myPersonId: string | null;
  people: PersonLine[];
  projects: Choice[];
  accounts: Choice[];
};

export type PersonPaper = {
  id: string;
  kind: string;
  title: string | null;
  isSafety: boolean;
  hasNumber: boolean;
  validUntil: string | null;
  status: "valid" | "ending" | "ended" | "no-date";
  isCurrent: boolean;
  fileName: string | null;
  fileMediaType: string | null;
  recordVersion: number;
  addedAt: string;
};

export type PersonCorrection = {
  id: string;
  message: string;
  state: "open" | "done" | "refused";
  answer: string | null;
  recordVersion: number;
  askedAt: string;
  decidedAt: string | null;
};

export type PersonRecord = {
  canManage: boolean;
  isMe: boolean;
  person: PersonName & {
    projectId: string | null;
    projectLabel: string | null;
    startedOn: string | null;
    leftOn: string | null;
    hasLeft: boolean;
    accountId: string | null;
    accountLabel: string | null;
    recordVersion: number;
  };
  papers: PersonPaper[];
  corrections: PersonCorrection[];
  history: {
    id: string;
    action: string;
    by: string | null;
    paperKind: string | null;
    paperTitle: string | null;
    fields: string[];
    at: string;
  }[];
};

export const PAPER_KINDS = [
  "national-id",
  "work-contract",
  "syndicate-card",
  "safety-training",
  "driving-licence",
  "health-certificate",
  "other",
] as const;
export type PaperKind = (typeof PAPER_KINDS)[number];

export const PAPER_FILE_MAX = 5 * 1024 * 1024;
export const PAPER_FILE_TYPES = ["application/pdf", "image/jpeg", "image/png"];

/** The viewer's language wins; a record kept in one language only shows that one. */
export const personName = (person: PersonName, locale: DashboardLocale): string =>
  (locale === "ar" ? (person.nameAr ?? person.nameEn) : (person.nameEn ?? person.nameAr)) ?? "";
export const personJob = (person: PersonName, locale: DashboardLocale): string =>
  (locale === "ar" ? (person.jobAr ?? person.jobEn) : (person.jobEn ?? person.jobAr)) ?? "";

const tag = (locale: DashboardLocale) => (locale === "ar" ? "ar-EG" : "en-GB");

/** A calendar day (YYYY-MM-DD): the same day whatever the time zone of the device. */
export const dayText = (day: string, locale: DashboardLocale): string =>
  new Intl.DateTimeFormat(tag(locale), { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));

/** A moment stored in UTC, shown by the clock in Egypt. */
export const momentText = (moment: string, locale: DashboardLocale): string => {
  const date = new Date(`${moment.slice(0, 19).replace(" ", "T")}Z`);
  return Number.isFinite(date.getTime())
    ? new Intl.DateTimeFormat(tag(locale), {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "Africa/Cairo",
      }).format(date)
    : "";
};

export const countText = (value: number, locale: DashboardLocale): string =>
  new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-US").format(value);

export type SendResult<T> = { ok: true; data: T } | { ok: false; status: number; code: string };

/** One command to the same-origin server: JSON, or a form when there is a file. */
export async function sendPeople<T>(
  path: string,
  method: "POST" | "PUT",
  body?: Record<string, unknown> | FormData,
): Promise<SendResult<T>> {
  const csrf = csrfToken();
  if (!csrf) return { ok: false, status: 401, code: "CSRF" };
  const isForm = body instanceof FormData;
  try {
    const response = await fetch(path, {
      method,
      credentials: "same-origin",
      cache: "no-store",
      headers: { "X-CSRF-Token": csrf, ...(body && !isForm ? { "Content-Type": "application/json" } : {}) },
      body: isForm ? body : body ? JSON.stringify(body) : undefined,
    });
    const answer = (await response.json().catch(() => ({}))) as { data?: T; code?: string; status?: string };
    if (response.ok && answer.data !== undefined) return { ok: true, data: answer.data };
    return { ok: false, status: response.status, code: answer.code ?? answer.status ?? "FAILED" };
  } catch {
    return { ok: false, status: 0, code: "NETWORK" };
  }
}

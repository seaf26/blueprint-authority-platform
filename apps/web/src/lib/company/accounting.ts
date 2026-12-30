/**
 * A contractor company's own books (spec 370): what the Accounting pages receive, and how they send. All money is whole
 * piastres. The API decides who sees what and checks every value; the checks here only help while typing.
 */
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { formatMoneyMinor } from "@/lib/i18n/money.mjs";
import { csrfToken } from "@/lib/onboarding-client";

export const ACCOUNTING_PATH = "/dashboard/company/accounting";
export const ACCOUNTING_TIME_ZONE = "Africa/Cairo";
export const PROJECT_LINES = ["materials", "labour", "equipment", "subcontractors", "site"] as const;
export const PAPER_TYPES = "image/jpeg,image/png,image/webp,application/pdf";

export type ProjectLine = (typeof PROJECT_LINES)[number];
export type CostLine = ProjectLine | "office";
export type Place = {
  id: string;
  kind: "contract" | "outside";
  label: string;
  client: string | null;
  number: string | null;
  active: boolean;
  recordVersion: number | null;
  contractValueMinor: number | null;
};
export type Named = { nameAr: string | null; nameEn: string | null };
export type CostAccount = { id: string; costLine: CostLine; nameAr: string; nameEn: string };
export type Account = {
  id: string;
  key: string | null;
  group: "own" | "owe" | "income" | "cost";
  costLine: CostLine | null;
  nameAr: string;
  nameEn: string;
  code: string | null;
  active: boolean;
  recordVersion: number;
};
export type WaitingCode =
  | "approve-list"
  | "write-codes"
  | "approve-bills"
  | "bills-sent-back"
  | "approve-budgets"
  | "budgets-sent-back"
  | "petty-waiting"
  | "petty-answered"
  | "split-certificates"
  | "confirm-bank"
  | "bank-sent-back";
export type Overview = {
  started: boolean;
  today: string;
  canStart: boolean;
  can: { keep: boolean; direct: boolean; seeBooks: boolean; seeMoney: boolean; seeCosts: boolean; seePetty: boolean };
  settings: {
    startDate: string;
    directorLimitMinor: number | null;
    recordVersion: number;
    listVersion: number;
    listApproved: boolean;
    listApprovedBy: string | null;
    canApproveList: boolean;
  } | null;
  accounts: Account[];
  outsideProjects: Place[];
  waiting: { code: WaitingCode; count: number; path: string }[];
};
export type Paper = { id: string; mediaType: string };
export type Bill = {
  id: string;
  kind: "supplier" | "wages";
  state: "draft" | "waiting" | "sent-back" | "approved" | "cancelled";
  placeId: string | null;
  supplierName: string | null;
  taxNumber: string | null;
  billNumber: string | null;
  billDate: string;
  dueDate: string;
  netMinor: number;
  vatMinor: number;
  deductionMinor: number;
  payableMinor: number;
  paidMinor: number;
  leftMinor: number;
  /** Given by cheques whose day has not come. The bill stays unpaid until then. */
  chequeMinor: number;
  late: boolean;
  asOrdered: boolean;
  hasArrived: boolean;
  checkNote: string | null;
  reason: string | null;
  needsDirector: boolean;
  isMine: boolean;
  recordVersion: number;
  can: { edit: boolean; send: boolean; decide: boolean; cancel: boolean; pay: boolean };
};
export type BillLine = {
  accountId: string;
  accountNameAr: string;
  accountNameEn: string;
  description: string;
  amountMinor: number;
};
export type BillPayment = {
  id: string;
  paidOn: string;
  /** The later date on a cheque. */
  dueOn: string | null;
  amountMinor: number;
  method: "transfer" | "cheque";
  reference: string | null;
  cancelled: boolean;
  cancelReason: string | null;
  files: Paper[];
};
export type BillDetail = Bill & {
  lines: BillLine[];
  payments: BillPayment[];
  files: Paper[];
  history: { action: string; by: string | null; at: string; reason: string | null }[];
  nobodyCanApprove: boolean;
};
export type BillList = {
  today: string;
  places: Place[];
  accounts: CostAccount[];
  canEnter: boolean;
  bills: (Bill & { hasPaper: boolean })[];
};
export type CertificateParts = {
  workMinor: number;
  vatMinor: number;
  retentionMinor: number;
  advanceMinor: number;
  deductionMinor: number;
};
export type Certificate = {
  id: string;
  source: "app" | "outside";
  placeId: string;
  /** Null for a certificate approved before its contract had payment rules. */
  number: string | null;
  client: string | null;
  approvedOn: string;
  dueDate: string | null;
  approvedMinor: number;
  receivedMinor: number;
  toConfirmMinor: number;
  leftMinor: number;
  /** What the certificate came to, less what the owner approved. */
  unsettledMinor: number;
  split: CertificateParts | null;
  splitSource: "accountant" | "calculated" | "certificate" | null;
  splitVersion: number;
};
/** The advance, retention given back, and settlements the owner approved in the app. */
export type ContractPayment = {
  id: string;
  kind: "advance" | "retention" | "settlement";
  placeId: string;
  client: string | null;
  approvedOn: string;
  baseMinor: number;
  vatMinor: number;
  deductionMinor: number;
  approvedMinor: number;
  receivedMinor: number;
  toConfirmMinor: number;
  leftMinor: number;
};
export type MoneyDue = {
  today: string;
  places: Place[];
  canEnter: boolean;
  certificates: Certificate[];
  payments: ContractPayment[];
  dueMinor: number;
  retentionMinor: number;
  unsettledMinor: number;
  waitingForSplit: number;
};
export type PettyMove = {
  id: string;
  number: number;
  kind: "top-up" | "return" | "receipt" | "count";
  state: "waiting" | "done" | "refused";
  on: string;
  amountMinor: number;
  expectedMinor: number | null;
  description: string | null;
  reference: string | null;
  reason: string | null;
  enteredBy: string | null;
  files: Paper[];
  recordVersion: number;
  can: { decide: boolean; addFile: boolean };
};
export type PettyFloat = {
  id: string;
  placeId: string;
  placeLabel: string;
  holderName: string;
  isHolder: boolean;
  active: boolean;
  recordVersion: number;
  givenMinor: number;
  spentMinor: number;
  waitingMinor: number;
  inHandMinor: number;
  moves: PettyMove[];
};
export type PettyCash = {
  today: string;
  canKeep: boolean;
  accounts: CostAccount[];
  candidates: { placeId: string; placeLabel: string; people: { id: string; name: string }[] }[];
  floats: PettyFloat[];
};
export type ProjectCost = {
  placeId: string;
  kind: "contract" | "outside";
  label: string;
  client: string | null;
  number: string | null;
  contractValueMinor: number | null;
  workMinor: number | null;
  budgetMinor: number | null;
  spentMinor: number;
  soFarMinor: number | null;
  expectedMinor: number | null;
  workPercent: number | null;
  spentPercent: number | null;
  lines: {
    line: ProjectLine;
    budgetMinor: number | null;
    beforeMinor: number;
    spentMinor: number;
    percent: number | null;
  }[];
  lastBudget: {
    id: string;
    version: number;
    state: "waiting" | "approved" | "sent-back";
    note: string | null;
    reason: string | null;
    lines: Record<ProjectLine, { budget: number; before: number }>;
  } | null;
  can: { writeBudget: boolean; decideBudget: boolean };
};
/** What a Site Manager gets: whole percentages, never an amount. */
export type ProjectShare = {
  placeId: string;
  label: string;
  workPercent: number | null;
  spentPercent: number | null;
  lines: { line: ProjectLine; percent: number | null }[];
};
export type Costs = { projects: ProjectCost[]; shares: ProjectShare[] };
export type MonthlyFiles = {
  month: string;
  firstMonth: string;
  thisMonth: string;
  canMake: boolean;
  files: {
    id: string;
    number: number;
    month: string;
    entries: number;
    totalMinor: number;
    madeBy: string | null;
    madeAt: string;
    importedAt: string | null;
  }[];
  next: {
    entries: {
      date: string;
      kind: string;
      reference: string | null;
      party: string | null;
      place: string | null;
      totalMinor: number;
    }[];
    totalMinor: number;
    listApproved: boolean;
    withoutCode: { id: string; nameAr: string; nameEn: string }[];
    unsplit: number;
  } | null;
};
export type AccountingFile = {
  id: string;
  number: number;
  month: string;
  totalMinor: number;
  entries: {
    date: string;
    kind: string;
    reference: string | null;
    party: string | null;
    place: string | null;
    lines: {
      code: string | null;
      nameAr: string | null;
      nameEn: string | null;
      debitMinor: number;
      creditMinor: number;
    }[];
  }[];
};

/** One movement of the bank account in the company's own books (spec 384). Money out is negative. */
export type BankItem = {
  key: string;
  on: string;
  kind: string;
  party: string | null;
  reference: string | null;
  amountMinor: number;
  place: string | null;
};
export type BankOpeningItem = {
  id: string;
  on: string;
  party: string;
  reference: string | null;
  amountMinor: number;
};
export type BankLine = {
  id: string;
  on: string;
  description: string | null;
  reference: string | null;
  amountMinor: number;
  paired: BankItem[];
  entered: ({ accountId: string; note: string | null } & Named) | null;
  suggestion: { key: string | null; sure: boolean; choices: number } | null;
};
export type BankFigures = {
  bankMinor: number;
  waitingMinor: number;
  correctedBankMinor: number;
  bookMinor: number;
  toEnterMinor: number;
  earlyMinor: number;
  correctedBookMinor: number;
  differenceMinor: number;
  openLines: number;
  openMinor: number;
  waiting: BankItem[];
};
export type BankStatement = {
  id: string;
  from: string;
  to: string;
  openingMinor: number;
  state: "matching" | "waiting" | "confirmed";
  recordVersion: number;
  importedBy: string | null;
  sentBy: string | null;
  decidedBy: string | null;
  reason: string | null;
  figures: BankFigures;
  lines: BankLine[];
  /** Rows of contracts this Director does not direct, only as sums. */
  hidden: { lines: number; linesMinor: number; waiting: number; waitingMinor: number };
  free: BankItem[];
  canKeep: boolean;
  canConfirm: boolean;
  isMine: boolean;
  nobodyCanConfirm: boolean;
};
export type BankCheque = {
  id: string;
  billId: string | null;
  party: string | null;
  billNumber: string | null;
  reference: string | null;
  givenOn: string;
  on: string;
  amountMinor: number;
  state: "later" | "not-cashed" | "on-statement";
};
export type BankPage = {
  today: string;
  startDate: string;
  canKeep: boolean;
  bank: {
    name: string | null;
    lastDigits: string | null;
    openingMinor: number;
    recordVersion: number;
    canChange: boolean;
    items: BankOpeningItem[];
  } | null;
  accounts: ({ id: string; key: string | null } & Named)[];
  canUpload: boolean;
  statement: BankStatement | null;
  statements: {
    id: string;
    from: string;
    to: string;
    closingMinor: number;
    confirmedBy: string | null;
    confirmedAt: string;
  }[];
  cheques: BankCheque[];
};
export type BankCheck = {
  problem: "rowsDiffer" | "beforeStart" | "alreadyImported" | "statementOpen" | "sameRows" | "statementGap" | null;
  differenceMinor: number;
  newRows: number;
  known: number;
  beforeStart: number;
  startsLate: boolean;
};

export const nameOf = (one: Named, locale: DashboardLocale) =>
  (locale === "ar" ? (one.nameAr ?? one.nameEn) : (one.nameEn ?? one.nameAr)) ?? "";

/** The amount without its currency; every page says once that amounts are in Egyptian pounds. */
export const egp = (minor: number | null, locale: DashboardLocale) => {
  if (minor === null) return "—";
  const text = formatMoneyMinor(minor, null, locale);
  return text.replace("-", "\u2212");
};

/** A count or a running number, in the digits of the page's language. */
export const whole = (value: number, locale: DashboardLocale) =>
  new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB").format(value);

export const percent = (value: number | null, locale: DashboardLocale) =>
  value === null
    ? "—"
    : new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB", { style: "percent" }).format(value / 100);

/** A date of a paper ("2026-12-20"), which has no time zone of its own. */
export const day = (value: string | null, locale: DashboardLocale) =>
  value === null
    ? "—"
    : new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", { dateStyle: "medium", timeZone: "UTC" }).format(
        new Date(`${value}T00:00:00Z`),
      );

export const monthName = (value: string, locale: DashboardLocale) =>
  new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${value}-01T00:00:00Z`));

export const moment = (value: string, locale: DashboardLocale) =>
  new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: ACCOUNTING_TIME_ZONE,
  }).format(new Date(value));

export { billPayable, fileRows, minorFrom, partsTotal } from "./accounting-math.mjs";

export type Sent<T> = { status: "saved"; data: T } | { status: "refused"; code: string | null } | { status: "offline" };

/** Sends one accounting command. "offline" only when nothing answered, so a receipt may be kept on the phone. */
export async function sendAccounting<T = { id: string; recordVersion: number }>(
  path: string,
  method: "POST" | "PUT",
  body: Record<string, unknown> | FormData,
): Promise<Sent<T>> {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return { status: "offline" };
  let response: Response;
  try {
    response = await fetch(`/api/company/accounting${path}`, {
      method,
      credentials: "same-origin",
      headers: {
        "X-CSRF-Token": csrfToken() ?? "",
        ...(body instanceof FormData ? {} : { "Content-Type": "application/json" }),
      },
      body: body instanceof FormData ? body : JSON.stringify(body),
    });
  } catch {
    return { status: "offline" };
  }
  const payload = (await response.json().catch(() => null)) as { code?: string; data?: T } | null;
  if (response.ok && payload?.data) return { status: "saved", data: payload.data };
  return { status: "refused", code: payload?.code ?? null };
}

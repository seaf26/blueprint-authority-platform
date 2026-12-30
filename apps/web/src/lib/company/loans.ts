import type { PersonName } from "./people";

/** Spec 379: loans of a company's own people. The shapes follow contracts/openapi/company-loans.yaml. Money is piastres. */
export type LoanState = "asked" | "checked" | "approved" | "running" | "closed" | "refused" | "withdrawn";
export type LoanMonth = { month: string; amountMinor: number };

export type LoanBrief = {
  id: string;
  person: PersonName;
  hasLeft: boolean;
  state: LoanState;
  amountMinor: number;
  askedMonths: number;
  months: number;
  /** Null until HR set the plan. */
  firstMonth: string | null;
  instalmentMinor: number;
  paidOn: string | null;
  repaidMinor: number;
  leftMinor: number;
  next: LoanMonth | null;
  /** Months that ended and have no entry yet. */
  toRecord: string[];
  askedAt: string;
  recordVersion: number;
};

export type LoanEntry = {
  id: string;
  kind: "salary" | "skipped" | "hand";
  month: string | null;
  day: string | null;
  amountMinor: number;
  enteredBy: string | null;
  /** A wrong entry stays readable and does not count. */
  takenOut: boolean;
};

export type LoanStep = {
  id: string;
  action: string;
  by: string | null;
  at: string;
  details: Record<string, unknown> | null;
  reason: string | null;
};

export type Loan = LoanBrief & {
  isMe: boolean;
  thisMonth: string;
  today: string;
  approvedOn: string | null;
  /** Null as well for whoever records the money: they do not read why. */
  reason: string | null;
  answer: string | null;
  payMinor: number | null;
  mostMinor: number | null;
  hasRules: boolean;
  needsPay: boolean;
  mostShare: number | null;
  mostAmountMinor: number | null;
  coming: (LoanMonth & { othersMinor: number })[];
  others: LoanMonth[];
  entries: LoanEntry[];
  waitsFor: string[];
  mayCheck: boolean;
  mayApprove: boolean;
  mayRefuse: boolean;
  maySendBack: boolean;
  mayWithdraw: boolean;
  mayPay: boolean;
  mayUndoPaid: boolean;
  mayRecord: boolean;
  mayTakeOut: boolean;
  history: LoanStep[];
};

export type LoanOverview = {
  thisMonth: string;
  hasRules: boolean;
  rulesWait: boolean;
  /** HR, the directors and whoever records the money. */
  readsAll: boolean;
  /** HR and the directors. */
  readsRules: boolean;
  me: { personId: string; loans: LoanBrief[]; mayAsk: boolean } | null;
  /** People without a sign-in, for whom HR writes the request. */
  askFor: PersonName[];
  toCheck: LoanBrief[];
  toApprove: LoanBrief[];
  toPay: LoanBrief[];
  toRecord: LoanBrief[];
  current: LoanBrief[];
  ended: LoanBrief[];
};

/** The company's own limit: hundredths of a percent of the pay, an amount, or both. The app supplies neither. */
export type LoanRulesInput = { mostShare: number | null; mostMinor: number | null };
export type LoanRulesEntry = LoanRulesInput & {
  id: string;
  state: "waiting" | "confirmed" | "refused" | "replaced";
  enteredBy: string | null;
  enteredAt: string;
  decidedBy: string | null;
  decidedAt: string | null;
  mayDecide: boolean;
  recordVersion: number;
};
export type LoanRules = {
  canEnter: boolean;
  canDecide: boolean;
  hasDirector: boolean;
  inForceId: string | null;
  entries: LoanRulesEntry[];
};

export const LOANS_API = "/api/company/loans";
export const LOANS_PAGE = "/dashboard/company/loans";
export const loanPage = (id: string) => `${LOANS_PAGE}/requests/${id}`;
export const loanUrl = (id: string) => `${LOANS_API}/requests/${id}`;

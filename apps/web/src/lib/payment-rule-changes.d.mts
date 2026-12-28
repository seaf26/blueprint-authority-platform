import type { PaymentRules } from "./certificate-money.mjs";

export type StartingFigures = {
  work_minor: number;
  advance_paid_minor: number;
  advance_recovered_minor: number;
  retention_held_minor: number;
};
export type ProposalStatus = "waiting-owner" | "waiting-contractor" | "outdated" | "in-force" | "refused" | "withdrawn";
export type AnswerRole = "owner-ceo" | "contractor-director";
export type ProposalAnswer = {
  role: AnswerRole | "owner-procurement-manager";
  answer: "confirmed" | "refused" | "withdrawn";
  reason: string | null;
  answered_at: string;
};
export type RuleProposal = {
  id: string;
  status: ProposalStatus;
  content_digest: string;
  rules: PaymentRules;
  starting_figures: StartingFigures | null;
  replaces_rules_version: number;
  prepared_at: string;
  answers: ProposalAnswer[];
};
/** What people who agree the rules, or see certificate amounts, get. */
export type VisibleRuleState = {
  contract_id: string;
  contract_active: boolean;
  has_payment_rules: boolean;
  sees_rules: true;
  currency: string | null;
  contract_value_minor: number;
  retention_basis_points: number;
  rules_version: number;
  rules: PaymentRules | null;
  agreed_after_signing: boolean;
  starting_figures: StartingFigures | null;
  so_far: StartingFigures | null;
  proposal: RuleProposal | null;
  can_prepare: boolean;
  can_withdraw: boolean;
  can_answer: boolean;
  /** Only for the Procurement Manager. */
  before_rules?: { certificates: number; work_minor: number } | null;
  advance_fixed?: boolean;
};
export type PaymentRuleState =
  | { contract_id: string; contract_active: boolean; has_payment_rules: boolean; sees_rules: false }
  | VisibleRuleState;
export type FiguresForm = {
  work: string;
  advance: "" | "none" | "paid" | "app";
  paid: string;
  recovered: string;
  held: string;
};
export type FiguresReason = "work" | "advanceAnswer" | "paid" | "recovered" | "recoveredMore" | "held" | "moreThanWork";
export type AdvanceMode = "percent" | "fixed" | "recovering" | "none";
export function figureMinor(text: string, currency: string | null): number | null;
export function formFromFigures(
  figures: StartingFigures | null,
  rules: PaymentRules | null,
  currency: string | null,
): FiguresForm;
export function figuresFromForm(
  form: FiguresForm,
  currency: string | null,
): { ok: true; figures: StartingFigures } | { ok: false; reason: FiguresReason };
export function advanceMode(state: VisibleRuleState, form: FiguresForm, currency: string | null): AdvanceMode;
export function answerSteps(
  proposal: RuleProposal,
): Array<{ role: AnswerRole; state: "done" | "now" | "next" | "stopped"; answer: ProposalAnswer | null }>;
export function rulesNotice(state: PaymentRuleState): "your-turn" | "waiting" | "prepare" | null;
export function proposalBadge(status: ProposalStatus): "pending" | "approved" | "at-risk" | "rejected";

export function markChanges(
  rows: Array<[string, string]>,
  before: Array<[string, string]> | null,
  quiet?: string[],
): { rows: Array<{ label: string; value: string; was?: string | null }>; removed: Array<[string, string]> };

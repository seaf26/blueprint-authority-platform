import type { CertificateFigures, PaymentRules } from "./certificate-money.mjs";

export type CertificateStage =
  | "with-quantity-surveyor"
  | "with-resident-engineer"
  | "returned"
  | "with-owner"
  | "disputed"
  | "amount-missing"
  | "approved"
  | "part-paid"
  | "paid"
  | "nothing-to-pay";
export type CertificateLine = {
  work_item_id: string;
  item_code: string;
  description: string;
  unit: string;
  unit_rate_minor: number;
  quantity_before: string;
  quantity_this: string;
  quantity_to_date: string;
  amount_before_minor: number;
  amount_this_minor: number;
  amount_to_date_minor: number;
};
export type CertificateCalculation = {
  certificate_number: number;
  currency: string | null;
  rules_version: number;
  rules: PaymentRules & { retention_basis_points: number };
  contract_value_minor: number;
  advance_paid_minor: number;
  lines: CertificateLine[];
  before: CertificateFigures;
  this_certificate: CertificateFigures;
  to_date: CertificateFigures;
  digest: string;
  blocked_reason: "advance-unpaid" | "prices-missing" | null;
};
/** The amount fields are missing for people who may see only the stage (spec 363, section 10). */
export type CertificateSummary = {
  claim_id: string;
  business_version: number;
  concurrency_version: number;
  stage: CertificateStage;
  certificate_number: number | null;
  submitted_at: string | null;
  checked_at: string | null;
  certified_at: string | null;
  approved_at: string | null;
  payment_due_date: string | null;
  can_approve: boolean;
  calculated_minor?: number | null;
  approved_minor?: number | null;
  difference_minor?: number | null;
  reason?: string | null;
  paid_minor?: number;
};
export type CertificateHeading = {
  contract_id: string;
  has_payment_rules: boolean;
  sees_amounts: boolean;
  currency?: string | null;
  unsettled_minor?: number;
};
export type CertificateRow = {
  key: string;
  label: string;
  hint: string | null;
  before: number;
  current: number;
  toDate: number;
  kind: "line" | "subtotal" | "total";
};
export type CertificateRowCopy = {
  rateOf: string;
  bases: Record<"work" | "net" | "afterRecovery" | "afterRetention", string>;
  rows: Record<
    | "boq"
    | "boqHint"
    | "variations"
    | "work"
    | "recovery"
    | "recoveryDone"
    | "retention"
    | "retentionDone"
    | "net"
    | "vat"
    | "toPay",
    string
  >;
};
export function amountOnly(minor: number | null | undefined, currency: string | null, locale: "en" | "ar"): string;
export function percentText(basisPoints: number, locale: "en" | "ar"): string;
export function certificateRows(
  calculation: CertificateCalculation,
  locale: "en" | "ar",
  copy: CertificateRowCopy,
): CertificateRow[];
export function stepsDone(stage: CertificateStage): number;
export function stageBadge(
  stage: CertificateStage,
): "pending" | "in-review" | "approved" | "at-risk" | "overdue" | "rejected";

import type { CertificateFigures, PaymentRules } from "./certificate-money.mjs";
import type { StartingFigures } from "./payment-rule-changes.mjs";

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
export type CertificateVariationLine = {
  variation_order_id: string;
  item_code: string;
  description: string;
  value_minor: number;
  basis_points_before: number;
  basis_points_to_date: number;
  amount_before_minor: number;
  amount_this_minor: number;
  amount_to_date_minor: number;
};
export type VariationClaim = {
  claim_id: string;
  stage: "with-quantity-surveyor" | "with-resident-engineer" | "with-owner" | "returned";
  claimed_basis_points: number;
  checked_basis_points: number | null;
  checked_reason: string | null;
  certified_basis_points: number | null;
  certified_reason: string | null;
  returned_reason: string | null;
  can_check: boolean;
  can_certify: boolean;
  can_approve: boolean;
  can_send_back: boolean;
};
export type VariationPayment = {
  variation_order_id: string;
  business_version: number;
  item_code: string;
  changed_scope: string;
  payable: boolean;
  value_minor?: number | null;
  paid_basis_points: number;
  can_claim: boolean;
  claim: VariationClaim | null;
};
export type VariationPayments = {
  contract_id: string;
  has_payment_rules: boolean;
  sees_amounts: boolean;
  currency?: string | null;
  items: VariationPayment[];
};
export type CertificateCalculation = {
  certificate_number: number;
  currency: string | null;
  rules_version: number;
  rules: PaymentRules & { retention_basis_points: number };
  contract_value_minor: number;
  advance_paid_minor: number;
  lines: CertificateLine[];
  /** Absent on certificates approved before variations could be paid. */
  variation_lines?: CertificateVariationLine[];
  before: CertificateFigures;
  this_certificate: CertificateFigures;
  to_date: CertificateFigures;
  /** Present once the last of the retention has been returned: the certificate holds none. */
  retention_closed?: true;
  /** What happened before the rules, when they were agreed after the contract was signed. */
  starting_figures?: StartingFigures;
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
  /** Set on a claim for variation work, which has no bill item. */
  variation?: {
    item_code: string;
    changed_scope: string;
    claimed_basis_points: number;
    certified_basis_points: number | null;
    returned_reason: string | null;
  } | null;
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
    | "retentionClosed"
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

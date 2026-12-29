import type { ContractPayments } from "@/lib/contract-payments.mjs";
import type { VariationPayments } from "@/lib/payment-certificate-rows.mjs";
import type { PaymentRuleState } from "@/lib/payment-rule-changes.mjs";

export type PaymentStepKind =
  | "rules"
  | "variationCheck"
  | "variationCertify"
  | "variationApprove"
  | "variationReturned"
  | "approveAdvance"
  | "approveRetention"
  | "recordPayment"
  | "receipt";
export type PaymentStepTask = { kind: PaymentStepKind; id: string; path: string; at: string | null };

/** Rows for one contract; a part that could not be read is null and adds nothing. */
export function paymentStepTasks(read: {
  payments: ContractPayments | null;
  variations: VariationPayments | null;
  rules: PaymentRuleState | null;
}): PaymentStepTask[];

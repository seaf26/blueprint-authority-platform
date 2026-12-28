import type { PaymentRules } from "./certificate-money.mjs";
import type { AdvanceMode } from "./payment-rule-changes.mjs";

export type PaymentRulesForm = {
  advance: string;
  recovery: string;
  limit: string;
  release: string;
  hasVat: "" | "yes" | "no";
  vatRate: string;
  afterRecovery: "" | "before" | "after";
  afterRetention: "" | "before" | "after";
  deductions: Array<{ nameEn: string; nameAr: string; rate: string; base: "" | "work" | "net" }>;
};
export type PaymentRulesReason =
  | "advance"
  | "recovery"
  | "limit"
  | "release"
  | "vat"
  | "vatRate"
  | "vatBase"
  | "deduction"
  | "exceed";
export function formFromRules(rules: PaymentRules | null): PaymentRulesForm;
export function rulesFromForm(
  form: PaymentRulesForm,
  retentionBasisPoints: number,
  advanceMode?: AdvanceMode,
): { ok: true; rules: PaymentRules } | { ok: false; reason: PaymentRulesReason };

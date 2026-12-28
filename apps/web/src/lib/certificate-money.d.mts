export type PaymentRules = {
  advance_basis_points: number;
  recovery_basis_points: number;
  retention_limit_basis_points: number | null;
  completion_release_basis_points: number;
  vat: { basis_points: number; after_recovery: boolean; after_retention: boolean } | null;
  deductions: Array<{ name_en: string; name_ar: string; basis_points: number; base: "work" | "net" }>;
};
export type CertificateFigures = {
  boq: number;
  variations: number;
  work: number;
  recovery: number;
  retention: number;
  net: number;
  vat: number;
  deductions: number[];
  to_pay: number;
};
export function shareMinor(amountMinor: number, basisPoints: number): number;
export function certificateToDate(
  rules: Pick<PaymentRules, "recovery_basis_points" | "retention_limit_basis_points" | "vat" | "deductions"> & {
    retention_basis_points: number;
  },
  amounts: {
    contractValueMinor: number;
    advancePaidMinor: number;
    boqMinor: number;
    variationsMinor: number;
    advanceRecoveredMinor?: number;
    retentionHeldMinor?: number;
  },
): CertificateFigures;
export function percentToBasisPoints(text: string): number | null;

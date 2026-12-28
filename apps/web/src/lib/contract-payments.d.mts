export type PaymentStatus = "approved" | "part-paid" | "paid";
export type AdvanceStatus = PaymentStatus | "not-needed" | "paid-before" | "waiting-approval";
export type RetentionStatus = AdvanceStatus | "with-rest" | "blocked" | "nothing-held";
export type RetentionMissing =
  | "completion-certificate"
  | "completion-countersign"
  | "completion-date"
  | "defects-period"
  | "defects-period-running"
  | "open-defects";

export type DeductionMoney = { name_en: string; name_ar: string; basis_points: number; minor: number };

export type ContractTransfer = {
  id: string;
  transferred_at: string;
  verified_at: string;
  received_at: string | null;
  can_confirm_receipt: boolean;
  amount_minor?: number;
  transfer_reference?: string;
  evidence_file_version_ids?: string[];
};

export type ContractPayment = {
  id: string;
  kind: "advance" | "retention" | "settlement";
  /** Retention: 1 is the payment at completion, 2 is the last one. */
  sequence: number;
  status: PaymentStatus;
  approved_at: string;
  can_record_transfer: boolean;
  base_minor?: number;
  vat_minor?: number;
  deductions?: DeductionMoney[];
  amount_minor?: number;
  paid_minor?: number;
  reason?: string | null;
  guarantee_file_version_id?: string | null;
  transfers: ContractTransfer[];
};

export type PaymentDue = {
  base_minor: number;
  vat_minor: number;
  deductions: DeductionMoney[];
  to_pay_minor: number;
  currency: string | null;
};

export type RetentionPart = {
  status: RetentionStatus;
  missing: RetentionMissing[];
  can_approve: boolean;
  due: PaymentDue | null;
  payment: ContractPayment | null;
};

export type ContractPayments = {
  contract_id: string;
  has_payment_rules: boolean;
  sees_amounts: boolean;
  contract_active: boolean;
  advance?: {
    status: AdvanceStatus;
    can_approve: boolean;
    due: PaymentDue | null;
    payment: ContractPayment | null;
  };
  retention?: {
    completed_on: string | null;
    period_ends_on: string | null;
    open_defects: number;
    completion: RetentionPart;
    rest: RetentionPart;
  };
  settlements?: ContractPayment[];
  currency?: string | null;
  unsettled_minor?: number;
  can_settle?: boolean;
  position?: {
    contract_value_minor: number;
    advance_basis_points: number;
    recovery_basis_points: number;
    advance_paid_minor: number;
    recovered_minor: number;
    left_to_recover_minor: number;
    retention_basis_points: number;
    completion_release_basis_points: number;
    retention_held_minor: number;
    retention_returned_minor: number;
    retention_limit_minor: number | null;
  };
};

export declare function advanceBadge(status: RetentionStatus): "pending" | "approved" | "in-review";
export declare function transferTime(local: string, offsetMinutes?: number): string | null;
export declare function percent(basisPoints: number, locale: "en" | "ar"): string;

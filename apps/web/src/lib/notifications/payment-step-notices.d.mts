export type PaymentStepNoticeCode =
  | "payment-transfer-to-record"
  | "payment-approved"
  | "payment-receipt-to-confirm"
  | "payment-receipt-confirmed"
  | "payment-variation-claim-to-check"
  | "payment-variation-claim-to-certify"
  | "payment-variation-claim-to-approve"
  | "payment-variation-claim-checked"
  | "payment-variation-claim-certified"
  | "payment-variation-claim-approved"
  | "payment-variation-claim-sent-back"
  | "payment-rules-to-confirm"
  | "payment-rules-owner-confirmed"
  | "payment-rules-started"
  | "payment-rules-refused"
  | "payment-rules-withdrawn";

export const PAYMENT_STEP_NOTICES: Record<PaymentStepNoticeCode, { page: string; en: string; ar: string }>;

export function isPaymentStepNotice(code: unknown): code is PaymentStepNoticeCode;

export function paymentStepNoticeTarget(
  item: Record<string, unknown> | null | undefined,
  projectId: string,
): string | null;

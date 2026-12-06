export type PaymentStatus = "Unpaid" | "PartiallyPaid" | "Paid" | "Unavailable";

export type ApprovedIpcInput = {
  ipcId: string;
  issuedAt: string;
  paymentStatus: PaymentStatus;
  position: {
    paymentStatus: "Unpaid" | "PartiallyPaid" | "Paid";
    approvedPayableMinor: number | null;
    verifiedPaidMinor: number;
    balanceDueMinor: number | null;
    currency: string | null;
  } | null;
  dueDate: string | null;
};

export type MoneyPreview = {
  currency: string | null;
  gross_minor: number;
  retention_minor: number;
  net_minor: number;
  complete: boolean;
  payment_due_date: string | null;
};

export type WaitingClaimInput = { claimId: string; reCertifiedAt: string; preview: MoneyPreview | null };

export type PaymentRow = {
  ipcId: string;
  issuedAt: string;
  status: PaymentStatus;
  approvedMinor: number | null;
  paidMinor: number | null;
  balanceMinor: number | null;
  currency: string | null;
  dueDate: string | null;
  overdue: boolean;
};

export type WaitingRow = {
  claimId: string;
  reCertifiedAt: string;
  grossMinor: number | null;
  retentionMinor: number | null;
  netMinor: number | null;
  currency: string | null;
  dueDate: string | null;
};

export type PaymentFigures = {
  currency: string | null;
  rows: PaymentRow[];
  waiting: WaitingRow[];
  approvedMinor: number | null;
  paidMinor: number | null;
  balanceMinor: number | null;
  waitingNetMinor: number | null;
  overdueCount: number;
  overdueMinor: number | null;
  counts: { waiting: number; unpaid: number; partlyPaid: number; paid: number };
};

export function paymentFigures(input: { approved: ApprovedIpcInput[]; pending: WaitingClaimInput[]; today: string }): PaymentFigures;

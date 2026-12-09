export type AccountingCertificateInput = {
  ipcId: string;
  issuedAt: string;
  position: {
    approvedPayableMinor: number | null;
    currency: string | null;
    installments?: Array<{
      transferReference: string;
      amountMinor: number;
      currency: string;
      transferredAt: string;
      verifiedAt: string;
      receiptReceivedAt: string | null;
    }>;
  } | null;
};

export type AccountingEntry = {
  kind: "certificate" | "payment";
  at: string;
  ipcId: string;
  reference: string | null;
  currency: string | null;
  payableMinor: number | null;
  paidMinor: number | null;
  verifiedAt: string | null;
  receiptAt: string | null;
  balanceAfterMinor: number | null;
};

export function accountingEntries(certificates: AccountingCertificateInput[]): AccountingEntry[];

import { StatusBadge, type StatusKey } from "@/components/app/status-badge";
import type { Bill } from "@/lib/company/accounting";
import type { AccountingCopy } from "@/lib/i18n/accounting-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

const TONES: Record<Bill["state"], StatusKey> = {
  draft: "pending",
  waiting: "in-review",
  "sent-back": "at-risk",
  approved: "in-review",
  cancelled: "rejected",
};

export function BillStatus({ bill, copy, locale }: { bill: Bill; copy: AccountingCopy; locale: DashboardLocale }) {
  const paid = bill.state === "approved" && bill.leftMinor === 0;
  // Everything that is left was given by a cheque whose day has not come.
  const promised = bill.state === "approved" && !paid && bill.chequeMinor >= bill.leftMinor;
  return (
    <StatusBadge status={paid ? "approved" : bill.late ? "overdue" : TONES[bill.state]} locale={locale}>
      {paid
        ? copy.bills.states.paid
        : bill.late
          ? copy.bills.late
          : copy.bills.states[promised ? "cheque" : bill.state]}
    </StatusBadge>
  );
}

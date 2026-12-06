/**
 * Owner-side payment figures for one contract, built only from records the app holds:
 * Owner-approved IPCs with their verified payment position, and claims waiting for Owner approval.
 */

/** The one currency shared by every amount, or null when there are none or they differ. */
function sharedCurrency(currencies) {
  const known = [...new Set(currencies.filter(Boolean))];
  return known.length === 1 ? known[0] : null;
}

/** True when the date (YYYY-MM-DD) is before today (YYYY-MM-DD). */
function isBefore(date, today) {
  return typeof date === "string" && date < today;
}

export function paymentFigures({ approved, pending, today }) {
  const rows = approved
    .map((item) => {
      const position = item.position;
      const balance = position ? position.balanceDueMinor : null;
      const status = position ? position.paymentStatus : item.paymentStatus;
      return {
        ipcId: item.ipcId,
        issuedAt: item.issuedAt,
        status,
        approvedMinor: position ? position.approvedPayableMinor : null,
        paidMinor: position ? position.verifiedPaidMinor : null,
        balanceMinor: balance,
        currency: position ? position.currency : null,
        dueDate: item.dueDate,
        overdue: status !== "Paid" && typeof balance === "number" && balance > 0 && isBefore(item.dueDate, today),
      };
    })
    .sort((a, b) => b.issuedAt.localeCompare(a.issuedAt));

  const waiting = pending
    .map((item) => ({
      claimId: item.claimId,
      reCertifiedAt: item.reCertifiedAt,
      grossMinor: item.preview?.complete ? item.preview.gross_minor : null,
      retentionMinor: item.preview?.complete ? item.preview.retention_minor : null,
      netMinor: item.preview?.complete ? item.preview.net_minor : null,
      currency: item.preview?.currency ?? null,
      dueDate: item.preview?.payment_due_date ?? null,
    }))
    .sort((a, b) => a.reCertifiedAt.localeCompare(b.reCertifiedAt));

  const currencies = [...rows, ...waiting].map((row) => row.currency);
  const currency = sharedCurrency(currencies);
  const mixed = currency === null && currencies.some(Boolean);
  // A total is shown only when every part is known and in one currency.
  const sum = (values) => (mixed || values.some((value) => typeof value !== "number") ? null : values.reduce((total, value) => total + value, 0));
  const overdue = rows.filter((row) => row.overdue);

  return {
    currency,
    rows,
    waiting,
    approvedMinor: sum(rows.map((row) => row.approvedMinor)),
    paidMinor: sum(rows.map((row) => row.paidMinor)),
    balanceMinor: sum(rows.map((row) => row.balanceMinor)),
    waitingNetMinor: sum(waiting.map((row) => row.netMinor)),
    overdueCount: overdue.length,
    overdueMinor: sum(overdue.map((row) => row.balanceMinor)),
    counts: {
      waiting: waiting.length,
      unpaid: rows.filter((row) => row.status === "Unpaid").length,
      partlyPaid: rows.filter((row) => row.status === "PartiallyPaid").length,
      paid: rows.filter((row) => row.status === "Paid").length,
    },
  };
}

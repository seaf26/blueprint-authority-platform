/**
 * The accounting file for one contract (gap-closing plan step 1, 9 Dec 2026): the Owner-approved certificates and their
 * verified payments as dated entries, one row each, oldest first, so a finance team can import them into accounting
 * software. Built only from what the Payments page already reads for this person; nothing is estimated.
 *
 * A certificate entry carries the approved payable amount; a payment entry carries the verified transfer. "Balance after"
 * is that certificate's unpaid amount once the entry is counted. A certificate whose approved amount is not known yet
 * gives no certificate entry (its payments are still listed, with no balance).
 */
export function accountingEntries(certificates) {
  const entries = [];
  for (const certificate of certificates) {
    const position = certificate.position;
    if (!position) continue;
    const payable = Number.isSafeInteger(position.approvedPayableMinor) ? position.approvedPayableMinor : null;
    if (payable !== null) {
      entries.push({
        kind: "certificate",
        at: certificate.issuedAt,
        ipcId: certificate.ipcId,
        reference: null,
        currency: position.currency,
        payableMinor: payable,
        paidMinor: null,
        verifiedAt: null,
        receiptAt: null,
        order: 0,
      });
    }
    const payments = [...(position.installments ?? [])].sort(
      (a, b) => a.transferredAt.localeCompare(b.transferredAt) || a.verifiedAt.localeCompare(b.verifiedAt),
    );
    payments.forEach((payment, index) => {
      entries.push({
        kind: "payment",
        at: payment.transferredAt,
        ipcId: certificate.ipcId,
        reference: payment.transferReference,
        currency: payment.currency,
        payableMinor: null,
        paidMinor: payment.amountMinor,
        verifiedAt: payment.verifiedAt,
        receiptAt: payment.receiptReceivedAt,
        order: index + 1,
      });
    });
  }

  // Oldest first; a certificate comes before its own payments, then its payments in transfer order.
  entries.sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || a.ipcId.localeCompare(b.ipcId) || a.order - b.order);

  const unpaid = new Map();
  for (const certificate of certificates) {
    const payable = certificate.position?.approvedPayableMinor;
    if (Number.isSafeInteger(payable)) unpaid.set(certificate.ipcId, payable);
  }
  const running = new Map();
  return entries.map(({ order: _order, ...entry }) => {
    let balanceAfterMinor = null;
    if (unpaid.has(entry.ipcId)) {
      const before = running.has(entry.ipcId) ? running.get(entry.ipcId) : unpaid.get(entry.ipcId);
      balanceAfterMinor = entry.kind === "payment" ? before - entry.paidMinor : before;
      running.set(entry.ipcId, balanceAfterMinor);
    }
    return { ...entry, balanceAfterMinor };
  });
}

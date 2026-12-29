/**
 * Spec 374: what waits for this person in the newer payment steps of one contract. The API already says what each
 * reader may do, so this only turns its "can_…" answers into rows. No amounts, and nothing for steps already done.
 */
export function paymentStepTasks({ payments, variations, rules }) {
  const tasks = [];
  const add = (kind, id, path, at = null) => tasks.push({ kind, id, path, at });

  if (rules?.can_answer === true && rules.proposal) add("rules", rules.proposal.id, "/payments/rules");

  for (const item of variations?.items ?? []) {
    const claim = item.claim;
    if (!claim) continue;
    const card = `/payments#variation-payment-${item.variation_order_id}`;
    if (claim.can_check) add("variationCheck", claim.claim_id, card);
    else if (claim.can_certify) add("variationCertify", claim.claim_id, card);
    else if (claim.can_approve) add("variationApprove", claim.claim_id, `/payments/certificates/${claim.claim_id}`);
    else if (claim.stage === "returned" && item.can_claim) add("variationReturned", claim.claim_id, card);
  }

  const page = "/payments/advance";
  if (payments?.advance?.can_approve) add("approveAdvance", "advance", page);
  for (const part of ["completion", "rest"])
    if (payments?.retention?.[part]?.can_approve) add("approveRetention", part, page);
  const approved = [
    payments?.advance?.payment,
    payments?.retention?.completion?.payment,
    payments?.retention?.rest?.payment,
    ...(payments?.settlements ?? []),
  ];
  for (const payment of approved) {
    if (!payment) continue;
    const card = `${page}#payment-${payment.id}`;
    if (payment.can_record_transfer && payment.status !== "paid")
      add("recordPayment", payment.id, card, payment.approved_at);
    for (const transfer of payment.transfers ?? [])
      if (transfer.can_confirm_receipt) add("receipt", transfer.id, card, transfer.transferred_at);
  }
  return tasks;
}

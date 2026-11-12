# Payment IPC quantity review notifications

## Goal

Notify the correct participant when a payment decision moves to the next
reviewer: the Contractor when the Quantity Surveyor records a decision or the
Resident Engineer records its certification, and the exact Quantity Surveyor
when the Resident Engineer returns the claim for further review. The Owner
account that raised a payment quantity dispute is also notified when the
Resident Engineer records the immutable response. The Contractor claim
submitter is notified when the Owner records its exact claim instruction.
Notices use the existing durable project notification store and live stream.

## Behavior and limits

- The QS decision transaction records a notification using the same committed
  workflow event ID, exact decision ID, and decision business version.
- The RE certification and return transactions each record a notification
  using their committed workflow event ID and exact immutable source ID/version.
- The RE dispute response transaction notifies only the Owner account that
  raised that exact dispute, while the same dispute, response, claim, Contract,
  and current Owner authority remain valid.
- The Owner instruction transaction notifies only the awarded Contractor's
  original claim submitter, after its exact QS/RE/claim/Contract sources and
  current scoped `contract.read` access resolve.
- The source resolver re-reads the exact decision, IPC claim, Contract, current
  submitter account, awarded Contractor company, and current `contract.read`
  permission. A changed source or revoked/inactive recipient suppresses the
  notice.
- The RE return resolver targets only the exact QS account that recorded the
  source decision and rechecks its current execution appointment and
  `payments.ipc.qs-certify` grant. The RE certification resolver targets only
  the original claim submitter with current Contract read access.
- QS decision, RE certification/return, and Owner instruction notices target
  the same-project Contract payments workspace anchored to the exact
  claim-history card. The RE dispute response notice targets the same-project
  Contract payments workspace anchored to its exact Owner dispute-history card,
  `#ipc-owner-dispute-{disputeId}`. The UI uses fixed English/Arabic text and does not
  show a quantity, reduction reason, amount, payment status, or file metadata
  in the notification.
- The immutable Contractor claim history remains the authoritative source for
  the decision details. Existing access checks and sealed financial data
  behavior are unchanged. No transfer, payment eligibility, or email behavior
  is added.

## Acceptance evidence to collect

- [ ] Isolated-MySQL test: one exact notice is created for the claim submitter
  alongside the QS decision and its outbox event; retry creates no duplicate.
- [ ] Isolated-MySQL tests: RE certification, RE return, Owner dispute
  response, and Owner instruction notices use their
  exact event, source, recipient, and claim target; wrong or revoked recipients
  are omitted, and notification copy exposes no comments or quantity data.
- [ ] Current recipient with exact Contract read access sees the fixed code and
  exact payments/claim target; response contains no quantity or amount fields.
- [ ] Wrong recipient, revoked access, inactive account, changed decision, and
  wrong-project source receive no notice.
- [ ] OpenAPI and API route inventory validate the notification code and target
  pattern; Web adapters reject a mismatched project or unsafe target.
- [ ] English/Arabic authenticated Contractor walkthrough confirms live
  delivery, navigation to the exact history card, read controls, RTL layout,
  and empty/denied behavior.
- [ ] Independent source review and owner review of the exact verified result.

No checks have been run for this implementation checkpoint. PL-16, F-02, and
W-05 remain open until the coordinated verification and review pass.

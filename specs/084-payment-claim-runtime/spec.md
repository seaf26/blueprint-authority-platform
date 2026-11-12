# Contractor IPC claim runtime — first slice

## Goal and boundary

Implement the first runtime path in the Payments module: a Contractor submits one or more quantity claims against exact accepted Site Grade A/B quantity records. The claim preserves the Site decision, accepted quantity, exact Contract work item, original drawing and inspection evidence references, and Grade B conditions. The API does not calculate money, certify the claim, set a due date, mark payment status, verify a bank record, or apply penalties.

This is a real persistence-backed API slice, not full Payments acceptance. Contract rates and periods, quantity reservation/release across returned IPCs, bank evidence verification, final-account reconciliation, payment calculations and owner acceptance remain open. No story or gate is Done from this slice.

## Unsent Contractor draft boundary — 2026-11-10

The Contractor can save a versioned quantity draft on the active Contract, resume it by work item, and explicitly discard it while retaining its immutable history. A draft is private to the current Contractor account, does not reserve quantity, and is not visible in QS/RE/Owner queues. Before submission, the API checks the submitted exact Site source IDs, versions, quantities, and work item against the active saved draft, then creates the claim and marks the draft submitted in the same transaction. Drafts contain no rates, amounts, bank evidence, or payment state. Regression sources exist but remain unrun pending the coordinated bulk pass.

## Confirmed rules inherited from accepted requirements

- Only an active Contract with a current completed three-party handover can supply Site payable evidence.
- Site Grade A/B accepted quantity is the source. Grade C/D is never a payable source. Grade B remains claimable with its open warning condition retained.
- The submission quantity must be positive and cannot exceed the exact accepted quantity minus quantities already in submitted/certified claims for that same Site accepted-quantity record.
- One claim may include several accepted Site quantity sources only when they all resolve to the same exact current Contract work item and unit. Different Contract items are submitted as separate claims.
- Each claim is scoped to one exact Contract/project and the submitting Contractor company; caller-supplied company, role, actor, evidence owner or storage metadata is ignored/rejected.
- All accepted quantities and original FileVersion evidence remain owned by Site/Controlled Evidence. Payments stores source references and does not mutate those modules.
- Writes are transactional, idempotent, audited, and published through the existing outbox. No client amount is accepted.
- Exact command retries revalidate current actor, Contract grant, availability, and handover, then bind the stored receipt to the immutable claim and exact claim-line rows plus the matching scoped outbox event. A mismatched or malformed persisted receipt conflicts; replay never creates another claim, line, audit, or event.
- QS-certification retries bind the saved result to the exact immutable aggregate and per-line decision rows and the matching QS outbox event, including the current QS actor and exact line evidence references. A mismatched or malformed persisted receipt conflicts; replay never creates a second certification or event.
- RE-certification retries bind the saved result to the exact immutable RE certification row, QS decision, claim/Contract versions, recorded SLA clock origin, and matching scoped outbox event. A mismatched or malformed persisted receipt conflicts; replay never creates a second certification or event.
- RE certification requires both the QS decision's business and concurrency targets to match the current submitted claim version; stale QS targets fail before RE records, audits, or outbox events are written.
- RE return-to-QS retries bind the receipt to the exact immutable return row and matching scoped event, including comments, target versions, QS decision, actor/role, source, and transition; replay returns the same return and event references.
- Owner-instruction retries bind the receipt to the immutable Owner instruction and the matching outbox event, while preserving its unpaid state and unavailable payment source. No replay creates a payment or transfer.
- Owner quantity-dispute and RE re-review retries bind their receipts to the exact immutable dispute/response rows and matching scoped outbox events, including actor, role, version, transition, source, and causation. A malformed or mismatched receipt conflicts; replay never creates another dispute, response, audit, or event.

## Intentionally not inferred

- Monetary rates, totals, rounding, due date, advance recovery, retention, penalties, certification or payment state.
- Whether a returned claim releases previously submitted quantity. Until that policy exists, submitted claim lines remain reserved and no return/void/release command is exposed.
- External bank verification, Paymob, legal signatures, or final-account reconciliation.

## First implementation task

`PAY-IPC-01`: add the Payments module-owned claim tables, a read-only Site accepted-quantity source port/adapter, the Contractor submit command with scoped authority and idempotency, a thin API endpoint, and MySQL tests proving exact source binding, Grade A/B behavior, over-claim denial, cross-contract denial, duplicate command replay/conflict, audit/outbox atomicity, and absence of amount/payment fields. Dashboard integration follows only after the API and public contract pass.

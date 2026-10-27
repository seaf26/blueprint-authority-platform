# Site contractor-drawing review history

## Goal

Make Consultant shop-drawing decisions traceable per exact Contract drawing series so rejected/revise decisions remain available to later penalty checks. This slice records decisions only; it does not calculate or apply a penalty.

## Approved basis

- Site owns Contractor drawing submission and Consultant review.
- Approved for Field alone makes the submitted immutable file version usable by Site work.
- Penalties PEN-01 counts Rejected and Revise and Resubmit once per decision on the same drawing; first and second decisions warn, third and later may create a Pending candidate only under a signed rule version.
- No charge applies without Owner approval. This slice has no charge, rate, formula, grace, cap, penalty-ledger, or payment behavior.
- Existing current grants, Contract/handover readiness, exact Design revision, evidence ownership, MySQL transaction, audit, outbox and idempotency requirements remain in force.

## Contract for this slice

- Review outcomes are `approved-for-field`, `rejected`, or `revise-and-resubmit`; every decision requires a reason and an exact submitted business version.
- Each drawing series has one stable Contract + discipline + drawing-number identity. A revised submission links to the exact prior decision and increments its series revision. The previous submission and review decision remain immutable historical records.
- The next revision is accepted only from a current `rejected` or `revise-and-resubmit` decision. A review can never make a rejected revision field-eligible.
- Review decision, audit, outbox event, idempotency receipt, and any series/version update commit atomically in MySQL.
- This API records source facts only. It emits no penalty event and does not infer an active signed Penalties rule.

## Non-goals and explicit blockers

- Penalty rule setup, rate/formula/currency/cap interpretation, calculation, dispute, Owner approval, or Payments reservation/application.
- The exact historical correction procedure for an already recorded drawing decision remains subject to an authorised reasoned correction; no correction command is introduced here.
- External CAD/Autodesk viewing and provider setup.

## Acceptance

1. Consultant can record each allowed outcome only for an exact current submitted drawing under an active Site-ready Contract, current handover, matching appointment/grant, current Design revision and exact owned FileVersion.
2. Rejection reasons are mandatory and preserved in a separate immutable decision record.
3. Contractor can submit the next revision only against the exact prior rejected/revise decision; it cannot revise an approved drawing through this route or skip/bifurcate a series.
4. Old rejected revisions never appear in Site field-eligible options; only the exact approved current revision does.
5. Concurrent review/revision attempts produce one committed decision or a safe conflict; exact retries replay and changed retries write nothing.
6. No amount, penalty status, or Payment mutation is produced.
7. Fresh isolated-MySQL tests, API/contract checks, Pint, PHPStan and `git diff --check` pass. Owner story/gate acceptance remains open.

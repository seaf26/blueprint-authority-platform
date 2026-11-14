# P-04 Manual NCR deadline source intake

## Purpose

Retain exact overdue manual NCR response-deadline facts in Penalties so the source can be audited and reconciled later. This slice does not interpret a Penalty rule or create a breach, liability, charge, or payment effect.

## Source and identity

- Site's deadline scanner is authoritative for detecting that an open manual NCR's current effective response deadline has passed.
- The event pins the exact NCR business version and either the baseline deadline tuple (`ncr-deadline`) or the exact appended revision tuple (`ncr-deadline-revision`).
- Stable event identity is derived from the NCR and exact deadline source tuple. Repeated scans do not add another event for that tuple.
- The Penalties consumer validates the strict event envelope, then asks Site's read-only source interface to match the exact manual NCR and baseline/deadline revision records, severity, scope, contract version, original/effective deadlines, and revision chain. It also checks timestamp consistency and that the effective deadline precedes detection. If a Contractor response advances the NCR's mutable business version before outbox consumption, an earlier positive event version remains valid only while all recorded immutable issue facts still match; a future version is rejected.
- Penalties stores the exact source facts in an append-only table and rejects changed facts for either an event replay or a duplicate exact source.

## Boundaries

- Candidate rows contain source timestamps, versions, severity, and scope only.
- No grace period, calendar, cap, rate, formula, liable party, rule interpretation, monetary amount, currency, approval, debt, charge, reservation, deduction, or settlement is inferred or written.
- Grade D NCRs are not included; they have a separate source path and do not use this manual deadline event.
- The Owner candidate card links to the exact open manual NCR anchor in the Site workspace, carrying the current project and Contract context. The target remains subject to the Site workspace's existing current-scope authorization.
- Official penalty lifecycle remains unavailable until the applicable signed Contract terms and decision authority are defined.

## Regression sources

- API consumer source covers valid baseline/revision source handling, idempotency, changed-payload replay rejection, overdue timestamp validation, and absence of financial columns.
- Source-binding regressions reject a mismatched severity, Contract scope/version, future NCR version, deadline revision, original deadline, or effective deadline even when the event envelope otherwise matches the v1 schema, and preserve delayed consumption after a response advances the mutable NCR version.
- Site lifecycle source covers stable baseline event emission and a distinct event for an exact deadline revision after it becomes overdue.
- The event schema and synthetic fixture are validated by `contracts/scripts/validate-penalty-source-events.test.mjs`.

## Verification status

Implementation and regression sources are present on `dev`. No tests, migrations, static checks, contract validators, or browser checks have been run. Keep P-04 open pending coordinated bulk verification, independent review, and its remaining signed-rule and lifecycle acceptance criteria.

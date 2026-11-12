# Plan

1. Add closed Tender aggregate/read/command/result/transition and v2-specialised event schemas using shared vocabulary.
2. Add a closed synthetic fixture schema and deterministic evaluator with supplied authority/state/version facts.
3. Exercise accepted and denied Tender cases, including idempotency, privacy, scope, versions, duty denial, and event binding.
4. Define standalone proposed OpenAPI 3.1 read/command endpoints; lint and bundle it without registering it in the aggregate API.
5. Record checks, mapping, and handoff requirements for serial integration.

Source business versions are fixture facts. Wire names below are proposed engineering names, not new approved business decisions.

## T-02 per-category expiry configuration checkpoint — 2026-11-09

The existing Tender runtime freezes the Owner-supplied expiry boolean for each
published evidence category. Required categories fail closed for missing or
explicitly expired dates; optional categories accept an absent date but still
fail an explicitly expired date. The API enforces this at upload and submission,
and the bilingual Contractor workspace presents the same frozen fact without
becoming an authority source. A focused upload-boundary regression now proves
that an accepted optional category persists a null expiry. Rubric, grants,
attempt limit, resubmission, evaluation, opening, and commercial behavior are
unchanged; bulk verification and Owner acceptance remain open.

## T-03 clarification, addendum, and acknowledgement checkpoint — 2026-11-09

Reconciliation confirms the existing Tender runtime binds a Contractor
acknowledgement to the current issued package record/business versions and the
specific issued addendum version; scopes it to the qualified bidder company and
Estimator actor; and records immutable, idempotent acknowledgement history and
audit/outbox evidence. Existing clarification reads conceal other bidder
records, and a scope-change response remains pending until an Owner publishes a
numbered addendum. The bilingual Contractor UI already represents these states
without email behavior. Added regression proof asserts the persisted company,
actor, exact versions, command identity, and audit reference after replay. No
runtime, schema, contract, or policy expansion is needed. Bulk verification,
route/OpenAPI parity, authenticated English/Arabic walkthrough, and Owner
acceptance remain open.

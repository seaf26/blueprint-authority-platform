# Tender alternative options — implementation ledger

## Task 1 — Versioned policy and data model

- [ ] Package publication stores `alternatives_allowed` as an immutable per-Tender value; omitted legacy requests resolve to disabled.
- [ ] Evaluation configuration versions optionally pin the minimum committee assessments and one configured final decision authority.
- [ ] Alternative proposal, private evidence, committee referral, member assessment, and authority decision records are append-only and exact-version scoped.
- [ ] Existing base bid, financial envelope, BOQ, and prices are unchanged.

## Task 2 — Scoped API lifecycle

- [ ] Contractor creates, uploads evidence to, and submits a separate alternative before the latest authorized bid deadline.
- [ ] Consultant refers an exact alternative to the current committee configuration.
- [ ] Current committee members append reasoned compliance assessments.
- [ ] The configured authority records admissible/not-admissible only after the configured assessment minimum is met.
- [ ] Current role, company, project, package, bid, grant, appointment, state, deadline, and version are rechecked transactionally.
- [ ] Commands are idempotent; changed retries conflict; audit/outbox commit atomically.
- [ ] Exact-file preview conceals stale/guessed/foreign IDs and logs full-byte delivery only.

## Task 3 — Public contracts

- [ ] Aggregate and phase OpenAPI, route inventory, JSON schemas, examples, and contract regression sources match runtime routes and safe projections.
- [ ] No financial amount, envelope ID, ciphertext, storage locator, ranking, recommendation, award, or LOA route is introduced.

## Task 4 — Bilingual workspaces

- [ ] Contractor can draft/submit alternatives and preview its exact option evidence.
- [ ] Consultant can refer an option to the configured committee.
- [ ] Committee members can assess compliance; the configured authority can record the final admissibility result.
- [ ] English/Arabic, RTL, loading/empty/denied/unavailable states, keyboard access, and localized values are covered.

## Task 5 — Review and bulk acceptance

- [ ] Regression sources cover positive, stale, retry, revocation, cross-company, deadline, version, audit/outbox, and financial-redaction paths.
- [ ] Independent source review passes.
- [ ] Run the coordinated API/MySQL, contracts/OpenAPI/route, Web lint/typecheck/build, and authenticated EN/AR walkthrough after coding.
- [ ] Keep T-04/T-06/W-05 open pending full acceptance and Owner review; push the coherent checkpoint to `dev`.

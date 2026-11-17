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
- Deferred API regression source added 2026-11-16: changed create-key reuse; stale package/base-bid create attempts with unchanged alternative write counts and base receipt; revoked-grant create/upload/submit attempts with unchanged alternative write, audit/outbox, controlled-file version/receipt, and fake private-object counts; assessment replay and changed reuse; non-authority decision denial; stale referral with no event/audit/outbox; exact evidence-stream completion after full bytes. See `TenderAlternativeOptionsTest` and the checkpoint in `spec.md`; execution remains deferred.
- [ ] Independent source review passes.
- [ ] Run the coordinated API/MySQL, contracts/OpenAPI/route, Web lint/typecheck/build, and authenticated EN/AR walkthrough after coding.
- [ ] Keep T-04/T-06/W-05 open pending full acceptance and Owner review; push the coherent checkpoint to `dev`.

## Local synthetic-preview note

- The local-only `LOCAL-ALTERNATIVES-001` package (`e3000000-0000-4000-8000-000000000800`) is additive; the existing published Tender remains immutable and continues to have alternatives disabled.
- Reuse the `qualified-contractor` preview identity with a separate Tender-scoped registration, passed qualification, submitted technical-only base bid, exact Contractor/Project Director/committee grants, and a current configuration whose one-assessment threshold and authority are the seeded committee member. The Director grant and roster reuse the current Design Project Director identity; Tender uses a separate deterministic Design appointment that authorizes only the `design-project-director` Tender role alias.
- The Contractor preview route is `/dashboard/tenders/e3000000-0000-4000-8000-000000000800/documents`. Its deterministic records include only private qualification/base-technical evidence; no financial envelope contents, price data, opening permission, award, or LOA are seeded.
- The local dashboard preview runs Tender, Design, then Tender again: the first Tender pass creates the project prerequisite and seeds alternatives only if the separate Tender-role appointment is active and current. Design preserves any recognized existing synthetic Design appointment unchanged and adds the deterministic Tender-role appointment; this works on clean seeds and reruns with the prior three-role appointment. The second idempotent Tender pass then seeds alternatives against that exact appointment. Source regressions cover this order, additive appointment seeding, the reused identity, and deterministic qualification rerun conflicts; executable verification remains deferred to the Tender bulk pass.
- Local setup checkpoint (2026-11-14): applied `2026_11_13_090000_create_tender_alternatives` to the guarded local MySQL database and ran `LocalDashboardPreviewSeeder` successfully. This provisions synthetic preview data only; lifecycle, authorization, UI, and bilingual acceptance remain pending the bulk verification pass.

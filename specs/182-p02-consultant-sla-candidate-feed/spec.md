# P-02 — consultant SLA breach candidate feed

## Goal

Expose immutable Site consultant-SLA breach facts to the Penalties workflow as pending candidates. Require exact penalty-rule provenance from the linked Tender package before a candidate can advance to human review. Keep candidate discovery read-only and non-monetary.

## Behavior

- The endpoint is contract-scoped and reuses the existing Owner `contract.read` authorization and indistinguishable not-found behavior of the Site breach history.
- Each row is projected from the exact immutable `consultant-sla-breach` and linked inspection references already recorded by Site.
- If the exact issued penalty-rules source is missing or malformed, the candidate is `awaiting-rules-source`; with a matching exact source it is `pending-review`.
- The read projection reports elapsed clock hours from the outage-adjusted deadline to the immutable breach-record time, the duration of the verified outage extension reflected between original and adjusted deadlines, and the actual A/B/C/D grade timestamp and elapsed clock time when a grade exists. These are time facts only; they do not interpret rule text, establish a grace threshold, or calculate a fee.
- The projection contains no formula, threshold, grace period, amount, currency calculation, approval, settlement, payment reservation, or deduction field.
- Site breach outbox events are retained in a Penalties-owned append-only source-intake table, deduplicated by event ID and exact source reference. The row records only immutable breach/inspection references, source times, and a payload digest. It is not a liability or charge record and has no amount, rule interpretation, decision, approval, settlement, payment reservation, or deduction state.
- The candidate endpoint remains a read-only projection; it does not mutate Site history or advance an intake row. Later rule configuration and a separately authorized decision lifecycle remain required before any financial status exists.
- Missing, duplicated, or mismatched Tender provenance remains unavailable by the existing fail-closed resolver.

## Non-goals

- No SLA formula, fee calculation, automatic notice, debt, invoice, penalty decision, payment ledger, IPC reservation, deduction, or Consultant-fee settlement.
- No new permission grant or actor role. The feed exposes only the breach history already visible through the same Owner contract-read scope.
- No email, signature, provider, production, or live financial effect.

## Owned implementation files

- `apps/api/app/Modules/Penalties/Services/ListConsultantSlaPenaltyCandidates.php`
- `apps/api/app/Modules/Penalties/Services/RecordConsultantSlaPenaltyCandidateSource.php`
- `apps/api/database/migrations/2026_11_11_000000_create_penalty_candidate_source_events.php`
- `apps/api/app/Modules/Penalties/Services/ConsultantSlaPenaltyCandidateProjection.php`
- `apps/api/app/Modules/Penalties/Http/Controllers/ListConsultantSlaPenaltyCandidatesController.php`
- `apps/api/routes/api.php`
- `apps/api/tests/Feature/Contracts/ExecutionAppointmentLookupTest.php`
- `apps/api/tests/Unit/Penalties/ConsultantSlaPenaltyCandidateProjectionTest.php`
- `apps/web/src/server/auth/dashboard-data.mjs`
- `apps/web/src/server/auth/bff.ts`
- `apps/web/src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/penalty-candidates/page.tsx`
- `apps/web/src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/penalty-candidates/loading.tsx`
- `apps/web/src/app/(main)/dashboard/projects/[projectId]/page.tsx`
- `apps/web/src/lib/i18n/dashboard-locale.ts`
- `apps/web/scripts/penalty-candidate-feed.test.mjs`
- `apps/web/scripts/penalty-candidate-page.test.mjs`
- `apps/web/package.json`
- `contracts/openapi/v1.yaml`
- `contracts/openapi/phases/contracts-phase.yaml`

## Deferred verification

Add tests now but run them with the coordinated bulk pass. Verify authorized and denied contract scope, missing/malformed/mismatched rule provenance, source reference immutability, no financial fields or writes, OpenAPI/route parity, API static checks, and the bilingual Owner page walkthrough. P-02 remains open until the full policy, review command, ledger rules, and all bulk checks are accepted.

## Implementation checkpoint — 2026-11-11

- **2026-11-11 source intake:** the Site consultant-breach outbox event now has a Penalties consumer. It validates the v1 breach and inspection references, project/contract scope, and source timestamps, then records immutable source facts transactionally through the shared event inbox. Repeated delivery is idempotent; a second event attempting to claim the same breach reference with different immutable facts is rejected.
- This is source intake only, not a Penalty liability decision. It adds no formulas, thresholds, amounts, currency, charge status, debt, IPC reservation, payment, or deduction. Existing candidate projection remains read-only and rules provenance remains fail-closed.
- The consumer requires the strict shared v1 envelope: exact producer, source-deadline evaluation, causation bound to the same inspection ref, exact scope and payload keys, and event occurrence equal to the escalation deadline. It rejects unknown fields and unbound evaluation/causation before writing.
- Regression coverage is added for valid intake, exact replay, same-ID payload drift, duplicate source-reference conflict, malformed reference/scope, impossible source timestamp ordering, producer/evaluation/causation drift, unknown fields, and absence of financial columns. Execution is deferred to the coordinated bulk verification pass.

## Implementation checkpoint — 2026-11-09

- **Task:** P-02 candidate feed on `feature/blueprint-completion`; the bounded
  ownership is the Penalties candidate projection/read path, its existing Site
  breach and P-01 provenance inputs, the specified API/web adapters, and their
  regression coverage. No Penalty event, formula, rate, threshold, charge,
  approval, ledger entry, IPC reservation, deduction, or settlement is created.
- The current candidate projection reads immutable Site breach facts and emits
  only `awaiting-rules-source` or `pending-review`. A review-ready source must
  match both the Contract's Tender package identifier and its pinned Tender
  business version. It remains non-monetary and cannot advance to a decision.
  P-01 provides the fail-closed source resolution; because source-registration
  authority and Tender `penaltyRules` publication are not yet approved, runtime
  candidates remain awaiting their rules source.
- **Focused evidence:** `php artisan test` for the Penalties provenance and
  candidate-projection units passed `9/9` with `40` assertions. Web candidate
  feed/page tests passed `3/3`. The focused Contracts feature test is blocked
  before execution by the unrelated migration
  `2026_11_09_090000_add_tender_addendum_supersession` attempting to drop
  `tender_addendum_single_successor_unique` while a foreign key still needs it.
- **Status:** Open. The missing source-registration/decision authority and
  independent separate-ledger policy remain explicit gates; coordinated API DB,
  OpenAPI/route, and bilingual walkthrough verification also remain pending.
- **Follow-up regression:** a source for the same package but a different
  Contract-pinned Tender business version is now held at
  `awaiting-rules-source`. Targeted Pint and PHPStan passed, and the Penalties
  provenance/candidate plus Tender pin reader PHP units passed `13/13` with
  `54` assertions. The web candidate feed/page checks passed `3/3`. The same
  isolated MySQL feature-test migration blocker remains unresolved and outside
  this P-02 slice.

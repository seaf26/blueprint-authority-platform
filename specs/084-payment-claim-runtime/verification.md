# Verification — Contractor IPC quantity claim slice

## Scope and status

Local implementation evidence for the first Contractor Payments flow. The quantity claim is implemented through the API, authenticated Next.js BFF, and dashboard page. This does not complete Payments or close any story/gate. QS and RE certifications, monetary calculations, due clock, Owner instruction, verified installment recording, final account, provider work, and owner end review remain open.

## Implemented behavior

- Payments owns immutable claim, line, command-receipt and audit rows. No amount or paid-status column exists in those tables.
- Site exposes a read-only typed accepted-quantity port. Payments checks the current Active/Available Contract, current three-party handover, exact Contract work item, exact current Site Grade A/B accepted quantity and linked source evidence; Site Grade C/D cannot be used.
- Contractor Site Engineer authority is rechecked from the current Contract-scoped `payments.ipc.submit` grant. Company, role, evidence owner and storage metadata are never accepted from the request.
- Each line is bounded by the exact accepted quantity minus already submitted claims. MySQL decimal arithmetic and Site source row locking are used. Grade B condition facts remain on the claim and in the response.
- The command commits claim, lines, retry receipt, audit, and transactional outbox event together. Public results expose exact reference IDs and FileVersion IDs only.
- The Contractor dashboard lists only current claimable accepted Site quantities, shows Grade B conditions, and sends only exact source IDs, business versions, quantities, and a retry-stable command ID. Its BFF binds the current server session, validates same-origin/CSRF, and sends the idempotency key to the API. The page states that submission does not certify or pay the claim.
- The Contractor can save, reload, resume, revise, and discard a server-persisted versioned quantity draft per Contract work item. Drafts are scoped to the current Contractor account, retain immutable version history, do not reserve quantity, and do not enter QS/RE/Owner queues. Submission requires the exact saved draft ID/version and matching lines; the API consumes that version atomically with claim creation. EN/AR UI identifies server-saved drafts, warns before leaving with unsaved edits, and requires explicit discard confirmation. API and web regression sources cover these paths; execution remains deferred to the coordinated verification batch.
- Each claim is restricted to one exact current Contract work item and unit; the dashboard first selects an item, while API source resolution independently enforces that all submitted Site sources match. Mixed-item attempts fail before persistence.
- Site's Grade A/B decision path locks the current signed Contract work item and checks the sum of prior accepted Site quantities plus the new quantity against that work item's signed quantity. It rejects excess quantity; an approved Contract change is represented by a new current signed version. This user-confirmed cap applies to Site acceptance, while Payments separately prevents a claim from exceeding its exact accepted quantity.

## Focused checks

The first RED run failed at the expected missing-table assertion. A later RED run failed with the expected `404` because the protected claim route did not yet exist. All tests use the disposable MySQL schema `blueprint_authority_payments_work_20261027`; the pre-existing `blueprint_authority_platform_test` schema was not migrated or reset.

Latest focused evidence:

- Contractor payment claim and Site source-reader MySQL tests: 4 passed / 67 assertions, using only `blueprint_authority_payments_work_20261027`.
- PHPStan on changed API modules/tests: 0 errors.
- Pint on changed API files: passed.
- Payments/closeout contract tests: 22 passed / 0 failed; OpenAPI lint: valid.
- Focused web data tests: 2 passed (options allowlist and session-bound submission); web typecheck and production build passed. The full Biome lint command exited successfully with existing informational class-order diagnostics across the repository.
- `git diff --check`: passed.
- Aggregate API PHPUnit suite: intentionally stopped after more than seven minutes cycling through unrelated migrations; it has no pass/fail result. The suite was using only the disposable Payments schema. Focused checks remain green.

## Remaining limitations

- A submitted claim remains quantity-only. Commercial rates and periods are not seeded or inferred; no amount, certification, due-date, penalty, bank-verification or payment status is computed.
- Quantity remains reserved by submitted claims; return/release behavior is intentionally not exposed until the rule is defined.
- The Site source adapter has a MySQL fixture test; multi-connection race behavior is not independently tested in this slice. Site's signed-total cap uses the current Contract work-item lock and MySQL decimal sum; a dedicated end-to-end grade A/B acceptance test remains a useful additional check.
- No deployment, merge, push, provider activation or real payment occurred.

## Deferred server-draft regression sources

- `apps/api/tests/Feature/Payments/SubmitIpcClaimTest.php` covers exact saved-draft/version binding, atomic submitted history, and rejection of mismatched or partial references.
- `apps/web/scripts/payment-claim-quantity.test.mjs` covers server draft save/restore/discard bindings, the save-before-submit gate, unsaved navigation warning, and bilingual labels.
- These are implementation/source records only. No command was run for this update; task acceptance remains pending the coordinated API/MySQL, web, and browser verification.

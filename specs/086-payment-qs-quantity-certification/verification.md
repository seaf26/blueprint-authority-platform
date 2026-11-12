# Verification

## Scope and status

Local implementation evidence for PAY-IPC-03A only. This checkpoint is not owner acceptance and does not close a story or gate. All API test commands below used MySQL database `blueprint_authority_payments_work_20261027`; no SQLite or shared schema was used.

## RED/GREEN evidence

- **RED — runtime:** `DB_CONNECTION=mysql DB_HOST=127.0.0.1 DB_PORT=3306 DB_DATABASE=blueprint_authority_payments_work_20261027 php artisan test tests/Feature/Payments/CertifyIpcQuantityTest.php` failed as intended before implementation: 1 test / 1 assertion, expected HTTP `201`, received `404` at the unimplemented QS command route.
- **GREEN — QS success/retry:** `DB_CONNECTION=mysql DB_HOST=127.0.0.1 DB_PORT=3306 DB_DATABASE=blueprint_authority_payments_work_20261027 php artisan test tests/Feature/Payments/CertifyIpcQuantityTest.php --filter=test_appointed_contract_scoped_qs_reduces_a_submitted_ipc_and_an_identical_retry_replays_it` — 1 test / 18 assertions passed.
- **RED/GREEN — strict optional reduction reason:** the same safety test first failed with `expected HTTP 400, received 201` for explicit JSON `reductionReason: null`; after validation was changed to allow omission only, it passed with 1 test / 45 assertions.
- **GREEN — current authority and safety denials:** `DB_CONNECTION=mysql DB_HOST=127.0.0.1 DB_PORT=3306 DB_DATABASE=blueprint_authority_payments_work_20261027 php artisan test tests/Feature/Payments/CertifyIpcQuantityTest.php --filter=test_qs_command_rejects_wrong_actor_scope_appointment_target_quantity_and_unexplained_reduction_without_writes` — 1 test / 45 assertions passed. It covers malformed explicit null, Contractor submitter denial, wrong Contract grant scope, revoked appointment, stale business/concurrency target, over-certification, missing reduction reason, and zero QS writes on each denial.
- **GREEN — transaction boundary:** `DB_CONNECTION=mysql DB_HOST=127.0.0.1 DB_PORT=3306 DB_DATABASE=blueprint_authority_payments_work_20261027 php artisan test tests/Feature/Payments/CertifyIpcQuantityTest.php --filter=test_full_quantity_certification_accepts_no_reason_and_outbox_failure_rolls_back_all_qs_writes` — 1 test / 9 assertions passed. A forced MySQL outbox trigger failure rolls back decision, receipt, audit, and outbox writes; full-quantity certification accepts no reduction reason.
- **GREEN — existing Claim regression:** `DB_CONNECTION=mysql DB_HOST=127.0.0.1 DB_PORT=3306 DB_DATABASE=blueprint_authority_payments_work_20261027 php artisan test tests/Feature/Payments/SubmitIpcClaimTest.php --filter=test_authorized_contractor_submits_exact_a_and_b_sources_and_replay_is_idempotent` — 1 test / 50 assertions passed after the canonical decimal request-shape tightening.
- **RED/GREEN — contract:** `node --test --test-name-pattern='QS quantity certification is an exact-version, decimal-string, non-monetary command' scripts/validate-payments-closeout.test.mjs` failed before the new OpenAPI path/schema; the full `node --test scripts/validate-payments-closeout.test.mjs` run passed 24 tests / 0 failures after the command, canonical decimal schema, examples, and public-command projection were added.
- **RED/GREEN — generic public decimal parity:** `node --test --test-name-pattern='every public IPC quantity command uses canonical decimal strings' scripts/validate-payments-closeout.test.mjs` initially failed because generic IPC submit/QS examples were numeric; it passed after the shared canonical-decimal schema and examples were aligned.

## Quality checks

- `./vendor/bin/pint app/Modules/Payments/Http/Controllers/CertifyIpcQuantityController.php app/Modules/Payments/Services/CertifyIpcQuantity.php app/Modules/Payments/Repositories/Contracts/IpcClaimRepository.php app/Modules/Payments/Repositories/Eloquent/EloquentIpcClaimRepository.php app/Modules/Payments/Http/Controllers/SubmitIpcClaimController.php tests/Feature/Payments/CertifyIpcQuantityTest.php` — passed.
- `./vendor/bin/phpstan analyse app/Modules/Payments tests/Feature/Payments/CertifyIpcQuantityTest.php tests/Feature/Payments/SubmitIpcClaimTest.php --memory-limit=1G` — passed, 0 errors.
- `npx --no-install redocly lint openapi/phases/payments-closeout.yaml` — valid with no OpenAPI errors. The installed Node 20.20.2 emitted Redocly's non-blocking Node-22 deprecation notice.
- `git diff --check` — passed with no output.

## Remaining limitations

- This command records quantity certification only. It does not create money, rate, period, due date, RE certification, Owner approval, payment/receipt, provider, or dashboard behavior.
- The focused Payments checks above pass. A full aggregate API suite was not run for this bounded slice; the existing worktree contains extensive independent dirty work, so aggregate failures would not be attributable to PAY-IPC-03A without a separate verification task.
- Seaf review and every story/gate acceptance remain open.

## QS measured quantity coding checkpoint — 2026-11-10

- Added an optional nullable measured quantity to each immutable QS line decision and exact history projection. The EN/AR queue displays the entered measurement and variance from the Contractor submission; certification remains an explicit separate value.
- Updated the API controller, BFF route/parser/types, OpenAPI, synthetic fixture and regression sources. Existing requests that omit measurement remain accepted, and a changed measurement under the same idempotency key conflicts.
- The prior RED/GREEN evidence above predates this change. No tests, migration, formatter, static analysis, OpenAPI validation, browser walkthrough or build was run for this checkpoint. PAY-IPC-03A remains unverified for the new behavior and open for owner review.

## QS queue progressive disclosure — 2026-11-10

- The pending QS queue now opens the first claim and places each additional claim behind a keyboard-operable native disclosure. Its summary keeps the claim reference/version, submitted quantity, and project-localized received time visible, reducing the number of simultaneous assessment forms while preserving direct access to all source evidence and decision fields.
- Disclosure state is retained across queue refreshes, including an intentionally collapsed claim; it does not clear measurements, quantities, reasons, or uploaded evidence. English and Arabic labels are localized, focus indication is visible, and the chevron transition respects reduced-motion preferences.
- Regression source was extended. No test, lint, typecheck, build, or browser walkthrough was run; this UI change remains queued for the coordinated bulk pass and PAY-IPC-03B review.

## RE queue progressive disclosure — 2026-11-10

- Applied the same native disclosure pattern to the Resident Engineer queue. The first pending claim opens by default; other claims show their claim/version, submitted and QS-certified quantities, and QS decision timestamp in the summary.
- The English and Arabic summary label is localized. Expansion state survives queue refreshes, form state remains mounted while collapsed, keyboard focus is visible, and the chevron respects reduced-motion preferences.
- Regression source was extended in `apps/web/scripts/payment-re-certification.test.mjs`. No workflow/API behavior changed. No test, lint, typecheck, build, or authenticated browser walkthrough was run; the UI remains unverified pending the coordinated bulk pass.

## QS reduction-reason field — 2026-11-10

- Changed the per-line QS reduction reason from a single-line input to the shared multiline textarea. The existing required-when-reduced validation, 4,000-character maximum, draft preservation, and command payload are unchanged.
- Extended `apps/web/scripts/payment-qs-certification.test.mjs` to cover the field type and bound. No test, lint, typecheck, build, or browser walkthrough was run; include this in the coordinated bulk pass.

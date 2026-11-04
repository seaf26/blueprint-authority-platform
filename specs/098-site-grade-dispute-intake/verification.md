# Verification — Site Grade C/D dispute intake

## Scope

- Task: BA-E14 AC1 only. Record an immutable Contractor Site Manager dispute against an exact Grade C or D decision.
- Branch/base: `feature/site-rfi-answer-inspection-link`, based on `dc1795b`.
- Database: local DBngin MySQL (`blueprint_authority_platform_test`). No Docker container was used.
- Review state: implementation and independent verification passed for this slice; awaiting Seaf's review. BA-E14 remains partial because RE/Owner decisions, notification routing, operative outcome, and payment effect are unresolved/out of scope.

## Implementation and verification evidence

- Focused MySQL dispute tests: `php artisan test tests/Feature/Contracts/ExecutionAppointmentLookupTest.php --filter='grade_dispute'` — 7 passed, 111 assertions.
- Additional MySQL tests covered Grade C and D separately, current role/grant/scope denial, stale and changed retries, exact retry concurrency, rollback when audit/outbox writes fail, original grade/IR immutability, foreign evidence rejection, exact original drawing pin, and exact IR-pinned FileVersion acceptance.
- Full Site feature suite: `php artisan test tests/Feature/Site` — 34 passed, 286 assertions.
- Route inventory: `php artisan test tests/Feature/Foundation/ApiRouteOpenApiInventoryTest.php` — 1 passed.
- Site and route/OpenAPI contract checks: `node --test scripts/validate-site.test.mjs scripts/lint-openapi.test.mjs scripts/validate-api-route-openapi-coverage.test.mjs` — 39 passed.
- Pint: passed for all changed PHP files.
- PHPStan: passed, 0 errors.
- `git diff --check`, including new implementation files: passed.

## Independent finding fixed

The fresh verifier showed that a FileVersion could pass by sharing a drawing owner scope even though it was not pinned to the original grade decision. The command now resolves the immutable drawing evidence reference from that decision's original Site outbox event and compares the full FileVersion reference. Regression coverage rejects unpinned evidence and keeps the original exact drawing version valid after a later drawing revision.

## Broader suite limitation

`npm test --prefix contracts` completed with 417 passed and 2 failed. The failures are existing PL-01 accepted-revision snapshot checks for broad cross-phase evidence-pin drift; the PL-01 scripts and reported failure fixtures are unchanged from `dc1795b`. Focused BA-E14 Site/OpenAPI/route checks passed as listed above. No PL-01 files were changed.

## Deliberate boundaries

- No RE or Owner adjudication, notifications, NCR, payment eligibility or payment changes were added.
- The original grade and inspection request remain immutable.
- No UI changes, provider setup, deployment, merge, or push were performed.

## Grade D immutability and receipt recheck — 2026-11-04 (E-06 partial)

- On current revision `cc28827`, the Grade D dispute submission regression asserts the persisted original grade and exact original decision reference, then verifies that both UPDATE and DELETE are rejected by the immutable dispute record.
- Fresh serial Herd/MySQL verification: `herd php ./vendor/bin/phpunit tests/Feature/Contracts/ExecutionAppointmentLookupTest.php --filter 'test_contractor_site_manager_can_submit_a_grade_d_dispute_without_changing_its_ncr_or_rejected_inspection' --testdox` — **1 test / 11 assertions passed**; `herd php ./vendor/bin/phpunit tests/Feature/Contracts/ExecutionAppointmentLookupTest.php --filter 'test_contractor_site_manager_reads_grade_d_dispute_receipt_history_with_persisted_submission_time' --testdox` — **1 test / 17 assertions passed**. A separate verifier reviewed the diff and reran both tests.
- E-06 remains partial: no RE/Owner adjudication, operative outcome, or dependent-inspection release is implemented. No task status, production behavior, or approval gate changed.

## Current branch recheck — 4 Nov 2026

- Re-ran both Grade D cases on `feature/site-rfi-localized-copy-test` at `a0abfec` with the current uncommitted test changes against the configured MySQL test database: submission immutability **1 test / 11 assertions**; receipt timestamp **1 test / 17 assertions**. A separate verifier independently reran both.
- The receipt's `submittedAt` matches persisted `submitted_at`; the original grade and exact decision reference remain immutable. These intake/receipt checks do not add adjudication or release authority.
- E-06 remains partial and Review until RE/Owner adjudication and dependent-inspection release are implemented and accepted.

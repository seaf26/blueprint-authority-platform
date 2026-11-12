# E-03 Grade C payment-lineage verification

## Scope and checkout

- **Task:** Independently verify the Grade C follow-up accepted-quantity regression in the E-03 checkpoint.
- **Repository:** `/Users/seafgamel/Documents/Construction Project/blueprint-authority-platform-pl14`.
- **Branch and base revision:** `feature/blueprint-completion`, `5470a1ddabdfa7f816a6e1d375bc1f9bcc1df6c3`.
- **Working state:** The checkout contains extensive pre-existing dirty and untracked files. They were preserved; review and checks were limited to the named regression, its report, and the payment reader.
- **Reviewed report:** `docs/superpowers/plans/2026-11-08-site-inspection-lifecycle-report.md`.
- **Reviewed test:** `apps/api/tests/Feature/Contracts/ExecutionAppointmentLookupTest.php`, method `test_grade_c_follow_up_requires_its_own_accepted_grade_before_it_can_supply_payment_quantity`.
- **Implementation inspected:** `apps/api/app/Modules/Site/Contracts/EloquentSiteAcceptedQuantityForPaymentReader.php`.

## Findings and correction

- The test records Grade C on the original synthetic inspection and asserts the response has no accepted-quantity ref and the accepted-quantity table remains empty.
- It creates a different correction follow-up ID, resubmits that record, claims it, records a separate Grade A at inspection business version 3, and reads the resulting quantity using quantity business version 1.
- The quantity is asserted to belong to the follow-up, Grade A, the exact synthetic contract work item, and the verified amount. The original remains `correction-required` with its Grade C decision; the table contains only the follow-up's quantity.
- The payment reader joins the accepted quantity to its Grade A/B decision and inspection, requires the inspection state to be `accepted`, checks contract/work-item lineage consistency, and filters grades to A or B. This supports the regression's claim that Grade C itself cannot supply a payment source and the distinct accepted follow-up can.
- **Confirmed gap fixed:** The test previously asserted only that the follow-up ID differed from the original. It now also asserts the follow-up's `predecessor_inspection_request_id` is exactly the original inspection ID.
- All IDs and versions in the regression are synthetic and scoped to the seeded contract, project, and work item. No production identifiers or live data are used.

## Policy gates preserved

- E-03 remains in Review; this verification does not establish task completion or owner acceptance.
- Detailed Grade D severity, redo action, responsible party, deadline/SLA, and notification recipients/delivery remain unresolved and gated. No policy or runtime behavior for them was added.
- BA-E17 performance scoring/window and any deduction remain unresolved and gated. The checkpoint describes only linked history without a score or deduction.

## Checks and limits

- `php -l apps/api/tests/Feature/Contracts/ExecutionAppointmentLookupTest.php` — passed: no syntax errors.
- `git diff --check -- apps/api/tests/Feature/Contracts/ExecutionAppointmentLookupTest.php` — passed with no whitespace errors in the scoped tracked-file diff.
- `git diff --no-index --check /dev/null docs/superpowers/plans/2026-11-08-site-inspection-lifecycle-verification.md` — returned exit status 1 because the comparison contains a new file; produced no whitespace diagnostics.
- PHPUnit and all bulk tests, validators, static analysis, builds, and browser checks were not run, per instruction; the bulk verification pass remains deferred.

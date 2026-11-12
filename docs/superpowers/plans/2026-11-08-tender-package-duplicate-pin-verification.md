# T-01 duplicate package pin verification

- **Task:** Fresh independent verification of T-01 / BA-T01 duplicate FileVersion pin rejection.
- **Repository:** `/Users/seafgamel/Documents/Construction Project/blueprint-authority-platform-pl14`
- **Branch:** `feature/blueprint-completion`
- **Starting revision:** `5470a1ddabdfa7f816a6e1d375bc1f9bcc1df6c3` (the scoped changes are uncommitted).
- **Reviewed paths:**
  - `apps/api/app/Modules/Tender/Services/TenderPackagePublicationService.php`
  - `apps/api/tests/Feature/Tender/TenderPackagePublicationTest.php`
  - `docs/superpowers/plans/2026-11-08-tender-package-duplicate-pin-report.md`
- **Preservation:** Existing dirty worktree and `tmp/` were preserved. No tests, broad checks, or unrelated files were run or changed.

## Findings

- **Guard coverage:** `packageBlockers()` calls `duplicatePackagePinIds()` before publication continues. That helper counts the FileVersion IDs emitted by `packagePins()`, which includes BOQ, every conditions and specifications pin, and each included revision from every Design freeze ref. Duplicate IDs are returned once in sorted order with the `file-version-duplicated` blocker.
- **Order and atomicity:** `publish()` runs the operation inside `DB::transaction()`. Existing command replay/conflict handling happens first; the current actor, role, work field, and readiness are checked next. Duplicate detection runs as part of `packageBlockers()` before availability/source reads and before the only `$this->packages->issue(...)` call. Thus blocked duplicate requests do not reach the issue operation that creates the package, pins, receipt, audit, and outbox effects. The existing fingerprint/replay/conflict logic remains around the same transaction and was not changed by this duplicate-pin behavior.
- **Regression sources:** The added cases cover BOQ/conditions reuse, conditions/specifications reuse, and BOQ reuse of a frozen drawing's FileVersion. Fixture setup creates those source IDs in the corresponding project document or Design revision records; the BOQ/drawing case uses `88000000-0000-0000-0000-000000000001`, the first frozen drawing version. Each case expects the tender guard and duplicate ID, then checks no package, manifest pins, Design freeze snapshots, command receipt, audit, or outbox rows were written.
- **Section pin:** The successful section-package case asserts the retained `['02']` section reference and the exact submitted BOQ FileVersion under kind `boq`.
- **No confirmed defect:** No code or test fix was needed. The service and regression assertions match the inspected fixture and API response shapes. Static checks passed below.

## Checks and results

- `php -l apps/api/app/Modules/Tender/Services/TenderPackagePublicationService.php` — passed: no syntax errors.
- `php -l apps/api/tests/Feature/Tender/TenderPackagePublicationTest.php` — passed: no syntax errors.
- `git diff --check -- apps/api/app/Modules/Tender/Services/TenderPackagePublicationService.php apps/api/tests/Feature/Tender/TenderPackagePublicationTest.php` — passed with no output.
- Automated tests — **not run**, as directed.

## Remaining unverified work

- Regression behavior, database effects, transaction behavior, concurrency, API integration, and idempotency still need the deferred automated and bulk verification after the code batch.
- The inspected service order supports the no-issue-before-guard claim, but no runtime/database test was run in this verification.
- T-01 is **not complete**; its broader acceptance criteria and owner review remain open.

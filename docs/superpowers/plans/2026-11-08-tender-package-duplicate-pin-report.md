# T-01 duplicate package pin report

- **Task:** T-01 / BA-T01 duplicate FileVersion pin rejection.
- **Revision:** `5470a1ddabdfa7f816a6e1d375bc1f9bcc1df6c3` on `feature/blueprint-completion` (worktree changes are uncommitted).
- **Changed paths:** `apps/api/app/Modules/Tender/Services/TenderPackagePublicationService.php`; `apps/api/tests/Feature/Tender/TenderPackagePublicationTest.php`; this report.

## Invariant and behavior

The publication manifest must contain each exact FileVersion at most once across BOQ, conditions, specifications, and all Design drawing pins. The service checks duplicates inside the publication transaction before issuing a package; duplicate pins return the existing `file-version-duplicated` blocker with the duplicate ID. It does not persist an issue number, manifest, command receipt, audit record, or outbox event for a blocked request. The existing idempotency fingerprint and replay/conflict handling remain in place.

The existing all-five-discipline current Design freeze check and Owner Procurement Manager authorization remain unchanged. A section package keeps its declared section reference and exact BOQ FileVersion. No BOQ-line partitioning or mapping is inferred or validated. Issued packages remain immutable.

## Regression coverage added

- Added a section publication assertion for the declared section reference and the exact BOQ version pin.
- Added duplicate regressions for conditions/specifications reuse and BOQ reuse of a Design drawing FileVersion, asserting blocked outcomes and no issue, manifest, freeze snapshot, receipt, audit, or outbox rows.
- Retained existing coverage for BOQ/conditions duplicate rejection, all-five freeze checks including sections, successful issuance, and identical replay versus changed-command conflict.
- **Not run:** automated tests, as directed for this coding batch.

## Source checks

- `php -l apps/api/app/Modules/Tender/Services/TenderPackagePublicationService.php` — passed, no syntax errors.
- `php -l apps/api/tests/Feature/Tender/TenderPackagePublicationTest.php` — passed, no syntax errors.
- `git diff --check -- apps/api/app/Modules/Tender/Services/TenderPackagePublicationService.php apps/api/tests/Feature/Tender/TenderPackagePublicationTest.php` — passed with no whitespace errors.
- `git diff --no-index --check /dev/null docs/superpowers/plans/2026-11-08-tender-package-duplicate-pin-report.md` — passed with no whitespace errors; exit status 1 is the expected `--no-index` result for a new file and its output was empty.

## Remaining limitations

- T-01 is not complete. Publication preparer separation-of-duties remains undefined because no authoritative persisted preparer relation exists.
- Deferred MySQL, transaction/concurrency, idempotency, API, contract, and bulk verification must run after the coding batch.
- Owner review and the broader T-01 acceptance criteria remain open.

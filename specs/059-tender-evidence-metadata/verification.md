# Verification

- Test-first red phase confirmed the upload DTO did not yet accept evidence classification.
- Focused MySQL ControlledEvidence tests: 12 tests / 75 assertions passed, including evidence kind persistence, immutable date-cast readback, replacement expiry correction, and exact tender-scope lookup denial.
- Full MySQL API suite after integration: 202 tests / 1,219 assertions passed.
- Laravel Pint passed.
- PHPStan passed with `--memory-limit=512M`; the configured 128 MB parallel worker limit exceeded memory.
- MySQL migration `2026_10_26_152000_add_classification_and_expiry_to_file_versions` applied.
- Tender submission OpenAPI now accepts six unique FileVersion selectors (the six baseline evidence kinds), rejects fewer than six or duplicate selectors, and defers package-specific bond-kind validation to the service. The new isolated contract regression test passed.
- `npm run lint:openapi` passed for nine documents. The combined `npm test` run executed 363 tests: 361 passed and 2 coverage tests failed only because the accepted EV-TENDER/BA-T09 operation pins #1/#3/#4 remain stale. Accepted pin files and the accepted Tender test file are unchanged.
- `git diff --check` passed.
- This slice stores evidence metadata only. Tender upload, authorization, qualification attempts, evaluation, format/expiry policy, and dashboard flow are still open; do not mark BA-T04/T-02 complete.

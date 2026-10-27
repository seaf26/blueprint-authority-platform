# Verification

## 2026-10-27 local implementation evidence

- The first isolated-MySQL test run used schema `blueprint_authority_tender_setup_20261027` and failed with `405` for the absent management mutations before production code existed.
- After implementation, `TenderSetupAdministrationTest` passed 4 tests / 31 assertions. It verifies create/update/retire, immutable supplied criteria versions and exact active selection, absent/expired/revoked/wrong-role/wrong-scope grant denial without writes, and that the catalog-only grant does not authorize publication, evaluation, award or bid opening.
- Focused Tender regression: `TenderSetupAdministrationTest`, `TenderPackagePublicationTest`, and `TenderPrequalificationSubmissionTest` passed 33 tests / 274 assertions against the same isolated MySQL schema.
- Pint passed; scoped PHPStan passed with 0 errors; Redocly passed all 9 documents with the existing health-endpoint warning; focused Tender/OpenAPI tests passed 28/28; `git diff --check` passed.
- The API only consumes an already-active exact Platform-company `platform-tender-operations` / `tender.setup.manage` grant. It does not create or provision that grant. Provisioning remains an external protected-Platform dependency.

## Independent verification and corrections (2026-10-27)

- Fresh verification found that a criteria version could be activated for a different Project + Work Field than the pair under which it was created. Criteria-origin Project/Work Field binding is now stored durably and checked on activation; cross-pair activation is rejected.
- Fresh contract comparison found an OpenAPI/error-body mismatch. The Tender setup contract now documents the actual mutation error envelope.
- Re-ran the isolated Tender API suite (`TenderSetupAdministrationTest`, `TenderPackagePublicationTest`, `TenderPrequalificationSubmissionTest`) against `blueprint_authority_tender_setup_20261027`: **81 tests / 663 assertions passed**. The exact setup test now passes **8 tests / 67 assertions** including retry idempotency and the new cross-pair activation denial.
- PHPStan: 0 errors. Tender-scoped Pint passed. Focused OpenAPI contract tests and `npm test` passed; Redocly lint passed with the pre-existing Foundation health-endpoint warning; `git diff --check` passed.
- Full API `format:check` still reports the pre-existing non-Tender import ordering in `apps/api/routes/api.php`; that shared file contains unrelated dirty work, so it was preserved. No Tender-specific formatting error remains.
- The protected Platform admin flow that assigns the management grant remains an external dependency; this API neither assigns nor self-grants it. No field values or rubric/thresholds were supplied or seeded. Story/gate and owner acceptance remain open.

Story and gate acceptance remain open for Seaf's review. No commit, push, merge, deploy, provider action, or grant provisioning occurred.

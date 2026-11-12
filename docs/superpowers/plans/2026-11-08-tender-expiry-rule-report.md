# T-02 per-category evidence expiry checkpoint

- **Task:** T-02, Tender qualification expiry requirement continuation.
- **Revision:** `5470a1ddabdfa7f816a6e1d375bc1f9bcc1df6c3` on `feature/blueprint-completion`.
- **Current status:** implementation checkpoint only. T-02 remains open for deferred bulk verification and Owner review.
- **Worktree:** already contained extensive unrelated dirty work. All existing changes and `tmp/` were preserved. The expiry implementation was already present in the dirty checkout; this checkpoint added the optional-category expired-date regression cases below and did not replace the existing implementation.

## Current behavior found

The revision baseline has no per-category expiry setting in the publication request or Tender configuration. The current dirty implementation adds the package-owned boolean map and uses it at upload, final submission, and Contractor read time. A historical configuration row with a null map resolves to all required categories being optional. A supplied date earlier than the server's current calendar day is rejected regardless of the category setting.

The live T-02 acceptance criterion remains package-specific status/resubmission, restricted-file denial after failed qualification, and private rival-company evidence. The linked BA-T04 criteria require listing required evidence and formats, rejecting missing or expired evidence, freezing exact versions and receipt time, and recording late attempts. This expiry rule supplies an Owner-configured date-presence requirement without changing the existing Pass/Fail rubric, authority, attempt limit, resubmission behavior, or audit/version flow.

## Implemented rule

- Publication stores one boolean per required evidence category; `bidBond` is included only when the package requires it.
- `true` requires a non-expired date at upload and submission. `false` allows no date, while any explicitly past date remains invalid.
- Historical null configuration remains readable as all categories optional. No historical rows or evidence are rewritten.
- The Contractor workspace receives and displays the category requirement, marks the upload date input required only where configured, and retains localized validation, empty, load-error, unavailable, and denied states in English and Arabic.
- No expiry duration, grace period, renewal rule, threshold, or additional qualification policy was introduced.

## Changed paths in this task slice

The shared checkout had these expiry-specific implementation paths already dirty when work began. The two API feature tests were extended in this checkpoint, and the report is new.

- `apps/api/app/Modules/Tender/Http/Controllers/PublishTenderPackageController.php`
- `apps/api/app/Modules/Tender/Http/Controllers/SubmitTenderPrequalificationController.php`
- `apps/api/app/Modules/Tender/Http/Controllers/UploadTenderPrequalificationEvidenceController.php`
- `apps/api/app/Modules/Tender/Models/TenderPrequalificationConfiguration.php`
- `apps/api/app/Modules/Tender/Repositories/Eloquent/EloquentTenderPackageRepository.php`
- `apps/api/app/Modules/Tender/Repositories/Eloquent/EloquentTenderPrequalificationRepository.php`
- `apps/api/app/Modules/Tender/Repositories/Eloquent/EloquentTenderRegistrationRepository.php`
- `apps/api/app/Modules/Tender/Services/ReadTenderPrequalification.php`
- `apps/api/app/Modules/Tender/Services/SubmitTenderPrequalification.php`
- `apps/api/app/Modules/Tender/Services/TenderPackagePublicationService.php`
- `apps/api/app/Modules/Tender/Services/UploadTenderPrequalificationEvidence.php`
- `apps/api/database/migrations/2026_11_07_090000_add_expiry_requirements_to_tender_prequalification_configurations.php`
- `apps/api/tests/Feature/Tender/TenderPackagePublicationTest.php`
- `apps/api/tests/Feature/Tender/TenderPrequalificationEvidenceUploadTest.php`
- `apps/api/tests/Feature/Tender/TenderPrequalificationSubmissionTest.php`
- `apps/web/scripts/tender-prequalification-expiry.test.mjs`
- `apps/web/package.json`
- `apps/web/src/app/(main)/dashboard/projects/[projectId]/tenders/new/tender-publication-form.tsx`
- `apps/web/src/app/(main)/dashboard/tenders/[tenderId]/prequalification/workspace.tsx`
- `apps/web/src/lib/i18n/dashboard-locale.ts`
- `apps/web/src/server/auth/dashboard-data.mjs`
- `contracts/fixtures/tender.fixture.json`
- `contracts/openapi/phases/tender.yaml`
- `contracts/schemas/tender-contracts.schema.json`
- `contracts/schemas/tender-fixture.schema.json`
- `contracts/scripts/validate-tender-evidence-schema.test.mjs`
- `docs/superpowers/plans/2026-11-08-tender-expiry-rule-report.md`

The OpenAPI/schema/fixture request shapes now include `required_evidence_expiry`; the revision baseline lacked this accepted setting, so the shared contract could not otherwise describe the configured policy.

## Regression coverage added

- Uploading `projectHistory` with no expiry date remains allowed when that category is configured as optional.
- Uploading `projectHistory` with a past expiry date is rejected even though that category does not require a date.
- Submitting an expired version is rejected when its category is configured as optional; no attempt or outbox message is created.
- Existing focused coverage in the same dirty feature suite covers required-date upload/submission rejection and configured publication persistence/validation.

Tests were **not run**, as instructed. The approved full completion plan and T-02 brief reserve all API/MySQL, Web, contract/schema, lint, typecheck, build, browser, and static-analysis execution for the later coordinated bulk pass.

## Source checks and results

- `php -l` passed for both edited Tender feature tests, the upload/submission/read services, the expiry configuration model, and the migration.
- `node --check apps/web/scripts/tender-prequalification-expiry.test.mjs` passed.
- Scoped `git diff --check` passed for the two edited API tests, Contractor workspace, and web expiry regression source.
- No test suite, contract validator, migration, browser flow, or broader static check was executed.

## Remaining risks and dependencies

- The implementation is still unverified by the required coordinated bulk pass, including publication-map edge cases, legacy-null behavior, all expiry branches, scope/role/version constraints, and English/Arabic UI paths.
- T-02 remains open for Owner review and its existing dependencies; this checkpoint does not claim T-02 complete or change any task status.
- The working tree contains substantial unrelated dirty work, which was not reviewed or modified as part of this slice.

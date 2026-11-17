# Tender qualification runtime — current evidence

## 2026-11-16 — Contractor expiry-policy clarity source checkpoint

Current source review confirmed the previously reconciled immutable per-package expiry map, exact required-category validation, historical `null` default to all-optional, upload and submission enforcement, and contract projection are present. The Contractor prequalification workspace now explicitly labels each category as expiry-required or expiry-optional in English and Arabic; the upload date field remains required only for configured-required categories. Added a deferred API regression source for successful submission with missing dates when all categories are optional, plus Web source assertions for the optional labels and both locale strings. Existing tests retain required-missing and optional-expired denial cases. No tests, lint, analysis, contract validation, build, browser walkthrough, or Notion update ran. T-02 remains open for the coordinated bulk pass and Owner review.

## Current checkout source reconciliation — 2026-11-10

The earlier 2026-11-07 “Current behavior and gap” statement in `brief.md` was stale relative to the current implementation. Source inspection found the immutable per-category expiry map, package publication validation/persistence, upload-time and submission-time missing/expired-date enforcement, legacy-null compatibility, and the `expiry_required` value in the Contractor read projection. See `TenderPrequalificationConfiguration`, `TenderPackagePublicationService`, `UploadTenderPrequalificationEvidence`, `SubmitTenderPrequalification`, and `ReadTenderPrequalification`.

This is not a verification result. No focused tests, contract/schema validation, static checks, web checks, or bilingual browser walkthrough were run for this reconciliation. T-02 remains open pending the coordinated bulk verification, full acceptance review, and owner review. Historical command results below are retained as historical evidence and do not substitute for checks on the current dirty checkout.

- **Worktree:** local, uncommitted changes on `feature/dashboard-login-action-gates`; accepted pins unchanged.
- **Database:** focused feature tests ran against MySQL `blueprint_authority_platform_test`.
- **Focused API checks:** `php artisan test --filter='TenderPrequalificationSubmissionTest|TenderPrequalificationEvidenceUploadTest|TenderRegistrationTest|TenderPackagePublicationTest|TenderPrequalificationConfigurationTest'` — 25 tests, 203 assertions passed.
- **Full API suite:** `php artisan test` — 211 tests, 1,301 assertions passed.
- **Code checks:** focused Pint passed; targeted PHPStan over changed ControlledEvidence and Tender files and routes passed with 0 errors.
- **Contract checks:** registration upload and evidence-schema contract checks passed; `npm run lint:openapi` passed for 9 documents, with existing warnings. The full contract suite passed 363/365; the 8-test phase-integration file passes. The only two full-suite failures are the existing stale accepted Tender evidence pins EV-TENDER/BA-T09#1/#3/#4; those pins were not edited.
- **Web checks at the prior checkpoint:** `npm run test:foundation` — 35/35 passed; `npm run typecheck` passed; `npm run build` passed.

## Contractor prequalification workspace continuation

- Added an authenticated, role-scoped read endpoint for the current Contractor's exact Tender registration. It returns only that company's Owner-configured evidence categories and MIME types, its own original FileVersion IDs and display metadata, configured deadlines, and its own immutable attempts/decisions. It omits object locators, object version IDs, checksums, and other bidders' records.
- Added tests proving the authorized Contractor can read the workspace, a Contractor without the exact submit grant is denied, and private storage metadata is not returned.
- Added the Next.js server-side session read and same-origin dashboard page at `/dashboard/tenders/{tenderId}/prequalification`. The page supports configured evidence upload, exact-version selection and submission, shows attempt status, and offers a second attempt only after a recorded Fail. BFF routes enforce origin, CSRF, session, strict fields and idempotency headers. The browser never receives Passport credentials.
- Upload retries retain the same idempotency key after ambiguous responses for the same file/category/expiry input. Submission retries retain the same command key until success or a definitive rejection.
- **Focused MySQL check:** Tender prequalification feature file — 6 tests, 49 assertions passed.
- **Full API:** `php artisan test` — 213 tests, 1,312 assertions passed.
- **Static:** targeted Pint passed; targeted PHPStan reported 0 errors.
- **Web:** dashboard data tests passed 28/28; foundation checks passed 38/38; typecheck passed; production build passed and includes the new Tender dashboard and BFF routes.
- **OpenAPI/integration:** OpenAPI lint passed for all 9 public documents with the existing warnings. The phase integration gate passed 9/9 after adding the workspace read to the aggregate API document.
- Tender reads its FileVersion evidence list through `ControlledEvidence`'s repository. Tender does not query or write the controlled-file table directly.
- Added `GET /api/v1/tenders/my-registrations`, which lists only published Tender registrations belonging to the current Contractor company and covered by a current grant for that exact Tender and project. The response excludes Owner and rival-company identity fields.
- Added the server-rendered `/dashboard/tenders` page and a My Tenders sidebar item. The page links each currently permitted registration to its prequalification workspace.
- **Registration-list focused MySQL check:** `TenderPrequalificationSubmissionTest` — 7 tests, 57 assertions passed, including filtering the item out after grant removal.
- **Current full API:** `php artisan test` — 214 tests, 1,320 assertions passed.
- **Current web:** `npm run test:foundation` — 39/39 passed; `npm run typecheck` passed; `npm run build` passed and includes `/dashboard/tenders`.
- **Current OpenAPI/integration:** OpenAPI lint passed for all 9 public documents; phase integration passed 9/9 with both new Tender read operations in the aggregate API.
- **Full contracts:** `npm test` — 363/365 passed. The two failures are the previously known stale accepted Tender evidence pins EV-TENDER/BA-T09#1/#3/#4; those files and pins remain unchanged.
- **Current work remains local and uncommitted.** No push, merge, deployment, or provider activation was made.

## Owner evaluation queue read

- Added `GET /api/v1/tenders/{tenderId}/prequalification/evaluation` for a current Owner Technical Evaluator grant scoped to that exact published Tender/project.
- It returns only unanswered submitted attempts for the Owner's Tender. Each exact FileVersion is re-resolved through ControlledEvidence using the submitting company, registration, Tender and registration version. The public DTO excludes checksums and storage locator/object version fields; malformed or stale source metadata fails closed.
- Added a server-session Next.js view at `/dashboard/tenders/{tenderId}/evaluation`. It displays the submissions and their exact evidence metadata; it does not record a Pass/Fail decision, open private file bytes or enable restricted-package/bid access.
- Added `GET /api/v1/tenders/my-evaluation-tenders`, which returns only published packages owned by the signed-in Client/Owner company and covered by a current exact Tender evaluator grant. The `/dashboard/tenders/review` list and sidebar link make the queue discoverable; the BFF keeps bearer credentials server-side and validates the response shape.
- **Focused MySQL check:** `TenderPrequalificationSubmissionTest` — 9 tests, 73 assertions passed, including exact Owner scope, grant revocation, rejection of a Contractor account and private-field exclusion.
- **Full API:** `php artisan test` — 216 tests, 1,336 assertions passed. `composer run format:check` passed; `composer run analyse` passed with 0 errors.
- **Web:** `npm run typecheck`, `npm run test:foundation` — 41/41, and `npm run build` passed; the build includes `/dashboard/tenders/review` and `/dashboard/tenders/[tenderId]/evaluation`.
- **OpenAPI:** all 9 public documents linted successfully with 5 existing warnings. The phase-integration gate passed 8/8. Full contract test result is being finalized separately; the previous full run remains 363/365 with the accepted stale Tender evidence pins EV-TENDER/BA-T09#1/#3/#4 unchanged.
- Evaluation criteria remain unresolved. This queue does not infer criteria, scores, Pass/Fail, resubmission eligibility or bidder access.

## Exact private evidence review access

- Added `GET /api/v1/tenders/{tenderId}/prequalification/evidence/{fileVersionId}/download`. It re-reads the current evaluator queue, requires the active exact Tender evaluator grant, and streams only a FileVersion pinned to an undecided submitted attempt. A version from another registration, a version no longer in the queue, or access after grant revocation fails closed.
- The download uses ControlledEvidence's private object delivery and immutable-version lookup, verifies stored bytes against the server checksum, returns attachment bytes with `private, no-store` and `nosniff`, and records start/completion audit events without exposing object keys or checksums.
- Added the server-session BFF proxy and a download link beside each exact evidence version in the evaluator queue. Decision controls remain absent because the authoritative project/work-field rubric content and pass threshold are still unresolved.
- **Focused MySQL check:** exact pinned evidence is downloadable by the current Owner evaluator, an unpinned version returns 404, revoking the exact evaluator permission returns 403, and denied/unpinned requests add no delivery audit rows.
- **Current work remains local and uncommitted.** No deployment, push, or provider activation was made.

### Checkpoint checks

- Focused MySQL evidence-download test: 1/1 passed, 10 assertions; the test uses `Storage::fake('local')` and leaves no evidence object behind.
- Full MySQL API suite after the implementation: 273/273 passed, 1,820 assertions. Pint passed; PHPStan passed with 0 errors.
- Web foundation suite: 73/73 passed; Next.js typecheck and production build passed; targeted Biome check passed for the download route, evaluator page and BFF.
- OpenAPI lint: all 9 documents passed with existing warnings. Added the exact phase operation to the aggregate API document; phase integration passed 8/8 afterward.
- Full contract suite before that aggregate registration: 361/365 passed. The 4 failures were (1) a Contracts API example missing `record_version`, (2) the phase-integration check reporting the new Tender operation absent from the aggregate (subsequently fixed; focused 8/8 now passes), and (3–4) the two PL-01 coverage checks reporting stale accepted EV-TENDER/BA-T09 and EV-CONTRACTS/BA-M12 pins/operation references. Those accepted pins were not edited. The full suite was not rerun after aggregate registration.
- `git diff --check` passed. The workcopy is still dirty with prior work preserved; this slice is local and has no commit or push.

## Implemented in this slice

- Package publication persists Owner-configured accepted MIME types for the six baseline evidence kinds; conditional bond requirements remain package-specific.
- A registered Contractor Contracts Manager can upload configured evidence through ControlledEvidence into the exact Tender/registration/company scope. The server detects MIME, checks the Owner allowlist, records optional expiry, verifies stored bytes by checksum, and returns no object-storage locator.
- A newly created upload writes Tender audit and outbox records inside the same metadata/receipt database transaction. Idempotent replay does not duplicate those effects.
- Initial prequalification submission resolves only current original FileVersions belonging to the exact registration, requires one version for each configured evidence kind and matching MIME, rejects explicitly expired versions, and records a late attempt after the authoritative deadline without creating a submission.
- Attempts, evidence pins, command receipts, late attempts and evaluator decision records use append-only database tables/triggers. Submission events and audit rows are committed transactionally.
- The new MySQL migration is applied to the local development database.

## Remaining or blocked

- Evaluator criteria do not yet have an authoritative persisted configuration/entity in the runtime contract. Do not accept arbitrary `criteria_id` values as real criteria; determine the correct upstream Owner setup before implementing evaluation.
- No evaluator Pass/Fail endpoint is implemented, so the permitted one-time resubmission cannot yet be exercised end to end.
- Restricted issued package reads, sealed-bid submission, bidder/evaluator dashboard views, broad full-suite verification and criterion-to-test mapping remain open.
- Policy does not say which evidence categories must have expiry dates. Explicitly expired evidence is rejected; missing expiry is not inferred as invalid.
- No commit, push, merge or deployment was made.

## Work-field scoping and current full-suite checkpoint (2026-10-26)

- Tender packages now carry a platform-managed `work_field_id`; publication fails closed if it is absent or inactive. `GET /api/v1/tender-work-fields` exposes only active catalog entries. No catalog values are seeded.
- Project-specific criteria assignment binds the exact `project_id`, `work_field_id`, immutable criteria ID and criteria version. Evaluation rejects missing or mismatched assignment and does not calculate a pass threshold.
- **Focused MySQL API:** package publication and evaluator tests — 17 tests, 146 assertions passed.
- **Full MySQL API:** `php artisan test` — 241 tests, 1,503 assertions passed.
- **Static:** Pint passed; PHPStan passed with 512M memory and 0 errors.
- **OpenAPI:** lint passed for all 9 documents with existing warnings. Aggregate OpenAPI now includes work-field listing and the Contracts contract-list/handover reads; phase-integration focused checks pass.
- **Full contracts:** `npm test` — 365 tests, 363 passed, 2 failed. Both failures are accepted PL-01 snapshot/pin mismatches for EV-TENDER/BA-T09 and EV-CONTRACTS/BA-M12 public operation references. No accepted pins were changed. The changed publication fixture/schema and aggregate operation checks pass.
- Remaining: authoritative catalog management/population, approved rubric content and threshold, publication field-selection UI, evaluator decision UI, restricted package-file authorization, sealed-bid workflow, and current criterion-to-story mapping.
- Work remains local and uncommitted. No push, merge, deployment, provider activation, or real payment occurred.

## Issued addenda and bidder access checkpoint

- `TenderIssuedDocumentsReadTest`: 12 tests, 114 assertions passed against MySQL. It verifies current qualification and exact Tender grant before restricted-document reads, denies revoked access and unpinned private versions, records the exact company acknowledgement for each addendum, and requires all issued addenda to be acknowledged before a sealed bid is accepted.
- This closes the implementation checklist item for restricted-document and sealed-bid qualification gates. Tender stories remain in progress pending remaining rubric/catalog decisions, official opening validations, and Owner acceptance.

## Conditional evaluator decision form checkpoint (2026-10-27)

- The Owner evaluation queue now returns the active criteria document only when its exact criteria ID/version is active for the Tender's Project + Work Field. With no active criteria it returns `criteria: null`; malformed criteria fails closed. Each submission includes the current registration record version needed for optimistic concurrency.
- The evaluator dashboard displays the returned criteria text and a Pass/Fail form. It collects a nonnegative integer score and requires a reason for Fail. It does not infer a score maximum or a passing threshold. Without active criteria, the decision controls are unavailable.
- The same-origin Next.js mutation checks trusted origin, double-submit CSRF, session cookie, strict input allowlist and idempotency key. The server-side BFF keeps the access token private and forwards exact attempt, registration, package and criteria versions to the existing scoped API command.
- **Focused MySQL:** `php artisan test tests/Feature/Tender/TenderPrequalificationSubmissionTest.php` — 15/15 passed, 130 assertions. Covers criteria absent/active, exact version metadata, scoped evaluator access, decision persistence and the existing denial/idempotency cases.
- **Web:** `npm run test:foundation` — 75/75 passed; `npm run typecheck` passed; targeted Biome check passed; `npm run build` passed and lists `/api/tenders/[tenderId]/prequalification/evaluate` and the evaluator page.
- **API static:** targeted Pint passed; targeted PHPStan reported 0 errors. **Contract:** OpenAPI lint passed for all 9 public documents with existing warnings.
- Full contract test run after fixing an unrelated stale Contracts example: `npm test` — 363/365 passed. The example's required `record_version` was added and its focused `public API projection keeps storage pins internal and exposes application FileVersion identity` test passes. The two remaining full-suite failures are the known PL-01 aggregate checks for stale accepted EV-TENDER/EV-SITE and EV-CONTRACTS evidence pins/operation references; those accepted pins remain untouched.
- Full API suite on the configured MySQL test database: `php artisan test` — 273/273 passed, 1,828 assertions.
- The evaluator UI is implemented but awaits the project's final owner review. No authoritative rubric values were supplied or seeded, so the form remains unavailable in deployments without an active exact Project + Work Field criteria record. Work remains local; no commit, push, merge, deployment or provider activation was made.

## T-02 package-owned prequalification requirements checkpoint (2026-11-04)

- Replaced the Tender web package-evaluation path's central criteria and numeric-score inputs with the exact `requirements_version_id` plus a Pass/Fail decision. The BFF, same-origin route, DTOs and evaluator page validate and forward only the requirements version, current concurrency versions, decision and a required Fail reason. The browser continues to receive only scoped evidence metadata; it receives neither credentials nor download/storage fields.
- Package publication now accepts an Owner-defined evidence-format map (1–20 categories, each with an explicit MIME allowlist) and requires the explicit `after_fail_until_deadline` resubmission rule. The new decision copy is present in both English and Arabic locale dictionaries. Contractor history exposes the package requirements version and no longer renders score or central-rubric fields.
- Tender OpenAPI now requires `requirements_version_id` for contractor attempts, contractor workspace, evaluator queue and evaluation commands; it documents the explicit resubmission rule and flexible Owner-defined evidence map. It rejects `score` and central criteria fields from the new evaluator command contract.
- The API evaluation queue now exposes `requirements_version_id`. Its existing central-criteria response remains only as a legacy API compatibility field; the package BFF intentionally ignores it. The legacy attempt response fields remain available for existing API consumers, while the new package path does not consume or render them.
- TDD evidence: the new BFF tests initially failed while the command still required criteria/score; after the requirements-version implementation, the focused package Pass/Fail command tests pass and assert criteria/score are absent.
- **Focused API:** `php artisan test tests/Feature/Tender/TenderPrequalificationSubmissionTest.php` — 16/16 passed, 142 assertions.
- **API syntax:** `php -l` passed for `EloquentTenderPrequalificationRepository.php` and `ReadTenderEvaluationQueue.php`.
- **Web:** `node --test scripts/dashboard-data.test.mjs` — 121/121 passed; `npm run typecheck` passed.
- **Contracts:** `npm run lint:openapi` passed for 9 public documents (existing Redocly warnings only); `node --test scripts/validate-tender.test.mjs` — 33/33 passed.
- `git diff --check` passed. This work remains local and uncommitted; no push, merge, deployment, provider activation or external message was made. Existing unrelated Site, preview-login and account changes were preserved.

## Isolated full-suite checkpoint (2026-11-05)

- **Checkout:** `codex/site-grade-d-arabic` at `5470a1d` with the existing local working-tree changes. The unrelated `tmp/` directory was left untouched.
- **MySQL API:** serial `php artisan test --compact` passed **593/593 tests / 5,112 assertions** against `blueprint_authority_platform_test` (928,163 ms). The only service prerequisite was a temporary persistence-disabled Redis instance bound to `127.0.0.1:36793`; it was stopped after the run.
- **Tender companion schema:** `node --test scripts/validate-tender-evidence-schema.test.mjs` passed **3/3** after correcting a malformed conditional-scope object. Tender JSON Schema now parses and mirrors the OpenAPI rules for 1–20 Owner-defined evidence categories, the required resubmission rule, optional clarification deadline, and exactly one section reference for section scope.
- **Contracts:** isolated `npm test --prefix contracts` passed **449/451**. The two failures are PL-01 accepted-operation snapshot checks. The aggregate validator reports only stale accepted fingerprints `EV-TENDER/BA-T09#1`, `#3`, and `#4` after current local Tender OpenAPI changes. The accepted pins were not changed; no Tender evidence refresh was approved in this checkpoint.
- **OpenAPI:** lint passed for all nine public documents with two warnings: the existing health route lacks a 4XX response, and `TenderEvaluationConfiguration` is unused. API route/OpenAPI coverage validation passed.
- **Web/PHP checks:** web foundation **185/185**; TypeScript passed; web lint exited 0 with 606 informational class-order diagnostics and 9 warnings; Pint passed; PHPStan reported 0 errors; `git diff --check` passed.
- **Build:** not run. The filesystem had only 618 MiB free while `apps/web/.next` occupied 2.5 GiB.
- **Tracker and gates:** the live 75-row Notion database remains **1 Done, 20 In progress, 11 Review, 42 Unverified, 1 Blocked**; no status changed. Site browser evidence still cannot cover Grade A–D because the synthetic Contract remains Site-locked. No signature, sealed-price opening, payment, email delivery, production release, or deployment occurred.

## 2026-11-05 — Owner Pass/Fail decision verification

- The Owner's two-stage decision is reflected in the Tender evaluator: pre-qualification is Pass/Fail bound to the exact published package requirements version, attempt, and pinned evidence; this stage exposes no score or central criteria. Weighted scoring remains a later technical/financial stage after separately authorized price opening.
- **Focused MySQL API:** `php artisan test tests/Feature/Tender/TenderPrequalificationSubmissionTest.php` — **18/18 passed, 137 assertions** against the isolated `blueprint_authority_platform_test` database. The regression now verifies that even a stored legacy project/work-field rubric is not returned in pre-qualification.
- **API static:** targeted Pint passed; targeted PHPStan passed with **0 errors**, including the fail-closed evidence decoder. **OpenAPI:** all 9 public documents linted successfully; existing health-operation 4XX warning remains.
- **Contracts:** `npm test` — **453/455 passed**. Both failures are the PL-01 accepted-pin checks. The source-pinned validator reports EV-TENDER test/schema/fixture drift and stale BA-T09#1/#3/#4 operations. Accepted evidence pins were preserved.
- **Web:** preview-login helpers and login flow passed **7/7** tests; the local login page rendered Owner, Consultant, and Contractor buttons, and all three local role sign-ins returned sessions. Targeted Biome and `npm run typecheck` passed. Local web/API seed-password configuration matched without exposing either value.
- **Build:** not run because the filesystem had 417 MiB free. The preview-login shortcut remains local-development-only and is absent unless explicitly configured. T-02 remains In progress pending Owner review, dependency completion, and full acceptance; no status was closed here.

## Current-checkout verification — 2026-11-05

- **Checkout:** `codex/site-grade-d-arabic` at `5470a1d` with the pre-existing uncommitted worktree changes. Synthetic data only; no commit, push, or release action.
- **Serial MySQL:** `TenderPrequalificationSubmissionTest.php` passed 18/18 (137 assertions); `TenderIssuedDocumentsReadTest.php` 27/27 (294); `TenderPackagePublicationTest.php` 18/18 (135); `TenderPrequalificationConfigurationTest.php` 1/1 (8). Across four sequential runs: 64 tests / 574 assertions. These cover package-bound requirements versions, configurable resubmission, Pass/Fail decisions, and denial of restricted documents to a failed bidder.
- **Focused contracts:** Tender schema and phase tests passed 40/40. OpenAPI lint passed all nine public documents; one existing unused `TenderEvaluationConfiguration` warning remains.
- **Aggregate contracts:** `npm test` passed 453/455. The two failing PL-01 checks report six unchanged accepted EV-TENDER mismatches: the test file, schema and fixture pins, and stale operations BA-T09#1/#3/#4. Accepted pins were preserved.
- **Web:** `npm run test:foundation` passed 197/197 under Herd Node 22.23.4; `npm run typecheck` passed; `npm run lint` exited 0 with 606 informational class-order diagnostics and 9 warnings.
- **PHP static:** Pint and PHPStan passed on the 18 changed Tender PHP files (0 PHPStan errors). A broader scan of the Tender feature-test directory finds one existing diagnostic in the untouched `TenderClarificationEmailCorrelationTest.php:48` (`assertTrue(true)` is already narrowed).
- **Build:** not run with 431 MiB free while the local Next dev server is active and `.next` occupies about 2.5 GiB.
- **Disposition:** T-02 remains In progress. T-01, PL-03, and PL-04 are incomplete dependencies; linked BA-T03/BA-T04/BA-T05 acceptance mapping and Owner review remain open. Pre-qualification is Pass/Fail against the exact published package requirements, with no numeric score or central rubric; weighted scoring and financial opening remain a separate gated stage. No task status changed.

## 2026-11-05 — T-02 acceptance checkpoint moved to Review

- **Checkout:** `codex/site-grade-d-arabic` at `5470a1d`; all existing local changes preserved.
- The live T-02 Done criteria are covered by current focused evidence: package-specific Pass/Fail and the configured single resubmission are checked in `TenderPrequalificationSubmissionTest.php`; unqualified bidders are denied restricted issued documents in `TenderIssuedDocumentsReadTest.php`; rival-company prequalification evidence read/download is denied in `TenderPrequalificationSubmissionTest.php`.
- Four serial MySQL suites passed 64 tests / 574 assertions. Tender schema/phase checks passed 40/40; OpenAPI lint passed all nine public documents. Web foundation passed 197/197, typecheck passed, and lint exited 0. The full contract suite remains 453/455 because of the unchanged accepted EV-TENDER/BA-T09 fingerprints; no evidence pins were refreshed. Production build remains unverified under the recorded low-disk constraint.
- **Disposition:** The stated T-02 criteria are ready for Owner review, so the Notion status moved from In progress to Review, not Done. T-01, PL-03, PL-04, linked BA-T03/BA-T04/BA-T05 acceptance mapping, and Owner acceptance remain open. Pre-qualification remains Pass/Fail against the exact package requirements version; post-opening technical scoring and financial opening stay separate and gated. No price was opened and no task was marked Done.

# Tender qualification runtime — current evidence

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

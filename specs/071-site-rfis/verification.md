# Site RFI verification

## Contractor submission dashboard checkpoint (2026-10-27; local evidence only)

- MySQL RED/GREEN: the new authorized source-list request first returned `404` with no route; the missing-handover regression first returned `201` instead of the expected denial; a superseded Design source first returned `201` instead of `409`. After implementation, `./vendor/bin/phpunit tests/Feature/Site/SiteRfiTest.php` passed: 12 tests / 54 assertions.
- Web BFF route tests: `node --test scripts/site-dashboard-routes.test.mjs` — 8/8 passed.
- Server adapter allowlist test: `node --test --test-name-pattern='Site RFI adapters' scripts/dashboard-data.test.mjs` — 1 passed (75 unrelated tests skipped by name filter).
- Web typecheck: `npm run typecheck` — passed (`next typegen`, `tsc --noEmit`). Focused Biome check of `site-rfi-form.tsx` and `site-dashboard-routes.test.mjs` — passed.
- API formatting and static analysis: `composer run format:check` and `composer run analyse` — passed; PHPStan reported 0 errors.
- OpenAPI: `node scripts/lint-openapi.mjs openapi/phases/site.yaml` — passed across 9 public contract documents. It reports five existing warnings in Foundation/Tender schemas; no Site contract warning/error.
- `git diff --check` — passed.

## Document Controller routing inbox and handover revalidation (2026-10-27)

- MySQL RED/GREEN: the new routing-options test first received `404` because the route did not exist. Two additional regressions first received `201` when the current handover reference had been removed, exposing a missing gate in existing RFI assignment and answer commands. Added current completed-handover checks to assignment, Design answer, and Design-answer attachment upload.
- After serialized migration/test execution, `./vendor/bin/phpunit tests/Feature/Site/SiteRfiTest.php` passed — 15 tests / 64 assertions. This includes eligible-assignee enumeration, grant revocation filtering, and concealed access after the Document Controller grant is revoked.
- `node --test scripts/site-dashboard-routes.test.mjs` — 9/9; focused Site RFI routing adapter test — 1/1.
- `npm run test:foundation` — 91/91; `npm run typecheck` and `npm run build` — passed. Build lists the routing inbox and assignment routes.
- Focused Biome and API Pint passed; PHPStan passed with 0 errors. Site OpenAPI lint passed; it reports existing Foundation/Tender warnings only. `git diff --check` passed.
- One initial full-file rerun collided with a simultaneous PHPUnit process on the shared test schema and failed during migrations, not application assertions. No test processes were left running; the explicitly configured `blueprint_authority_platform_test` schema was rebuilt, then the serialized 15-test run above passed.
- Full MySQL API suite after the serialized Site RFI run: `./vendor/bin/phpunit --no-output` — passed, 331 tests / 2,413 assertions.

## Contractor RFI history read checkpoint (2026-10-27; local evidence only)

- Focused MySQL test `test_contractor_rfi_history_shows_only_its_own_currently_readable_questions_and_formal_answers` — passed: 1 test / 8 assertions. It checks current-account isolation, formal answer projection, omission of private evidence IDs, and denial after grant revocation.
- `npm run test:foundation` — 92/92 passed. The focused BFF route and dashboard data adapter tests passed. `npm run typecheck` and `npm run build` passed; the build includes the private Site RFI history route and dashboard page.
- `composer run format:check` and `composer run analyse` passed; PHPStan reported 0 errors. Focused Biome check passed with no errors; `git diff --check` passed. Site OpenAPI lint passed across all 9 contract documents with the same five existing Foundation/Tender warnings and no Site error.
- A later combined Site RFI/full API PHPUnit attempt collided with an already-running PHPUnit process on the shared MySQL test schema and failed during schema reset. Treat that attempt as invalid verification, not an application assertion failure. Re-run the Site RFI suite and full API suite serially after the existing runner exits.
- No authenticated browser walkthrough or owner acceptance occurred. No Site story is marked Done; no commit, push, merge, deployment, or provider activation occurred.

## Earlier checkpoint limits (superseded where stated below)

- No authenticated browser walkthrough was performed. The dashboard relies on session-bound BFF routes, but this checkpoint is not user acceptance.
- At that checkpoint, RFI Document Controller routing, appointed Design Consultant answer integration, assignment/notification policy, response-history/read views, and the changed-work follow-up boundary remained open. Later sections record the implementation of those code paths as they were added; owner acceptance and any notification-policy work remain open.

## Design Consultant answer queue and form checkpoint (2026-10-27; local evidence only)

- MySQL RED/GREEN: the forged-source regression first received `201` when the RFI referenced a different Contractor drawing but the request supplied another current approved Design revision. After the API derived the revision from the RFI's exact Contractor drawing, the regression received the expected `409`. The serialized full `./vendor/bin/phpunit tests/Feature/Site/SiteRfiTest.php` passed: 19 tests / 85 assertions, including current drawing source, wrong-discipline denial, and idempotent replay.
- Web foundation: `npm run test:foundation` passed, 93/93. Site BFF route tests passed 11/11; focused Design response adapter test passed 1/1. Typecheck and production build passed before the final API-derived-reference adjustment; rerun them after the last code change before treating those checks as current.
- Contract checks: Site fixture validator passed 31/31 and OpenAPI lint passed for all 9 documents with five existing Foundation/Tender warnings. Full contracts `npm test` reported 393/396 with three failures; those failures have not yet been isolated. The Site validator and OpenAPI lint both pass.
- API PHPStan reported 0 errors; Pint passed. `git diff --check` passed.
- No authenticated browser walkthrough, owner acceptance, commit, push, merge, deployment, provider activation, or payment occurred. Answer attachments, notifications, changed-work follow-up and broader Site acceptance remain open.

## Exact-version attachment and private download checkpoint (2026-10-27; local evidence only)

- MySQL RED/GREEN: `test_answer_attachment_upload_requires_the_rfi_exact_current_drawing_and_discipline` exposed the upload source gap (initial `201`, corrected to concealed `404`). `test_rfi_attachment_download_requires_history_access_exact_reference_and_records_site_audit` verifies download of checksum-matched bytes for an attached exact FileVersion, append-only start/completion byte audit, no storage metadata in history, rejection of an unreferenced FileVersion, and denial for another account.
- Serialized `./vendor/bin/phpunit tests/Feature/Site/SiteRfiTest.php` passed: 21 tests / 104 assertions.
- Web BFF/data checks: `node --test scripts/dashboard-data.test.mjs scripts/site-dashboard-routes.test.mjs` passed 93/93. `npm run typecheck` passed after adding the download route and adapter. Site OpenAPI lint passed for all 9 public contract documents; the same five existing Foundation/Tender warnings remain, with no Site error.
- PHPStan passed with 0 errors; Pint passed for touched API files; focused Biome check passed; `git diff --check` passed.
- No authenticated browser walkthrough or owner acceptance occurred. Notifications, changed-work follow-up, and other Site workflows remain open. No story is marked Done; no commit, push, merge, deployment, provider activation, or payment occurred.

## Contractor-linked inspection follow-up to an issued RFI answer — 2026-10-28

- **Behavior:** a Contractor explicitly links an exact issued answer while submitting a new IR. MySQL verifies the source answer is current, issued, from the same active Contract/Project and original Contractor account, and the submitter has current `site.rfi.read`. Existing handover, work-item, drawing, evidence, `site.ir.submit`, audit, idempotency, and outbox checks remain in force. The linked IR detail displays the exact answer ID and business version.
- **MySQL:** full `ExecutionAppointmentLookupTest.php` passed **70/906** against dedicated DBngin schema `blueprint_authority_site_event_verify_20261028`; exact link/options cases include wrong-account and foreign-Contract denial, exact retry, changed-answer retry conflict, and no-write assertions. The dedicated schema was dropped after the run.
- **Contracts/API:** Site runtime-envelope plus Site fixture tests passed **35/35**, Site validator passed, scoped PHPStan had 0 errors, Pint passed, and `git diff --check` passed. The linked answer remains on the IR projection/audit; it is omitted from the outbox payload to comply with the closed shared event envelope.
- **Web:** data and BFF route tests passed **123/123** earlier in the slice; the inspection detail and Site route checks passed **22/22** after the final linked-answer display change. Next typecheck and production build passed; changed-file Biome lint passed.
- **Aggregate gate:** full Contracts tests returned **409/411** because accepted PL-01 evidence inventory pins remain stale. They were preserved. No authenticated browser walkthrough or Owner acceptance occurred. BA-E11 and E-05 remain open; no story is Done, and nothing was committed, pushed, merged, or deployed.

# Tasks — Contracts execution appointment source

- [x] Persist Contracts and execution appointment records with exact project/contract/company scope.
- [x] Bind the Contracts implementation to Identity's published execution appointment lookup.
- [x] Enforce Active contract, effective time, company, project, and contract matching.
- [x] Expose the bounded scoped contract lifecycle read through the existing API shape.
- [x] Verify current grant plus appointment integration and contract read projection using MySQL.
- [x] Run the full MySQL API suite, Pint, PHPStan, and `git diff --check` after the slice.
- [ ] Resolve the separate shared-contract evidence pin blocker during final integration review.
- [ ] Continue with the next Contracts/Tender runtime dependency; this slice remains unreviewed.

## Field-document read checkpoint — 2026-10-27

- Brief: expose the existing bounded `GET /api/v1/contracts/{contractId}/field-documents` contract and its shared dashboard read without creating signatures, commercial values, programme decisions, or Site transitions.
- Owned files: Contracts field-document controller/service and route; Site-owned read interface/DTO/query adapter; Contract feature coverage; session-bound dashboard adapter, typed projection, handover screen, and focused web coverage.
- Result: only `approved-for-field` Site contractor drawings for the exact current Contract business version are returned. The projection contains only its discipline, exact Shop Drawing and Design Revision references, Design Revision ID, and Site-owned FileVersion ID. Submitted and superseded versions do not leak. Contracts authorizes the caller first through the existing scoped contract read; Site retains ownership of its tables through the published read-only interface.
- Site gate unchanged: this read does not alter activation. Site actions continue to require the active contract plus completed current three-party handover; a pending programme baseline remains non-blocking as required by DEC-20.
- Evidence: focused MySQL `php artisan test tests/Feature/Contracts/ContractSiteHandoverTest.php` passed 7 tests / 121 assertions; `./vendor/bin/pint --test` and `./vendor/bin/phpstan analyse --memory-limit=512M` passed; Node 22 Contracts-phase tests passed 22/22 and validator passed; web `node --test scripts/dashboard-data.test.mjs` passed 70/70, `npm run typecheck` and `npm run build` passed; `git diff --check` passed.
- Full API gate: after resetting only the named disposable testing schema with `php -d memory_limit=1G artisan migrate:fresh --env=testing --force`, the serial direct PHPUnit run `php -d memory_limit=1G vendor/bin/phpunit --no-coverage --log-junit /tmp/blueprint-authority-phpunit-1027.xml` completed with 304 tests, 0 errors, and 0 failures. The earlier migration-table/table-exists failures were concurrent/repeated harness runs against the shared test schema, not a feature assertion failure.
- Remaining dependency: accepted LOA-to-contract lifecycle and legally validated Egyptian electronic-signature method remain unresolved; shared-contract evidence pins remain untouched; owner review remains required and no story is marked Done.

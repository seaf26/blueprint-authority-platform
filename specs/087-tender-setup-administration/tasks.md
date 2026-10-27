# Tasks

- [x] TENDER-SETUP-01 — inspect and reuse existing work-field/criteria storage and Platform operations authorization contracts; record exact owned files and API command names before coding.
- [x] TENDER-SETUP-02 — test-first work-field catalog create/update/retire API with durable reference behavior and deny cases.
- [x] TENDER-SETUP-03 — test-first immutable criteria-version creation and explicit activation for exact Project + Work Field; accept operator-supplied criteria only.
- [x] TENDER-SETUP-04 — prove catalog authority cannot publish/evaluate/award/open bids and existing publication/evaluation exact-field guards still hold.
- [x] TENDER-SETUP-05 — publish OpenAPI contract and run isolated MySQL, API static, contract, and diff checks.
- [x] TENDER-SETUP-06 — record evidence and leave story/gate acceptance open for Seaf's end review.

## Confirmed grant assignment boundary — 2026-10-27

- Only the protected Platform admin flow may assign the catalog-only Tender setup permission.
- The catalog/criteria management API must require an already active exact Platform-company grant and must not create, extend, or delegate access.

## 2026-10-27 implementation checkpoint — start

- **Starting revision / branch:** `eacc924` / `feature/dashboard-login-action-gates`; the worktree already contains unrelated tracked and untracked work, which remains preserved.
- **Owned files:** Tender setup HTTP controllers, service and repository contracts/implementations; the narrow published IdentityAccess company-scope authority seam only if necessary; Tender MySQL feature tests; Tender OpenAPI and this task's verification evidence.
- **Required contracts:** `specs/087-tender-setup-administration/spec.md`, `contracts/openapi/phases/tender.yaml`, the existing scoped-grant policy, and existing Tender publication/evaluation gates.
- **Planned API commands:** `POST /api/v1/tender-work-fields`, `PATCH /api/v1/tender-work-fields/{workFieldId}`, `POST /api/v1/projects/{projectId}/tender-work-fields/{workFieldId}/criteria-versions`, and `PUT /api/v1/projects/{projectId}/tender-work-fields/{workFieldId}/criteria-active-version`.
- **Required checks:** disposable MySQL schema `blueprint_authority_tender_setup_20261027`, focused Tender feature tests, Pint, scoped PHPStan, focused OpenAPI contract tests, Redocly lint, and `git diff --check`.
- **Next dependency:** write an isolated-MySQL authorization/immutability feature test and watch it fail before adding production behavior.

## 2026-10-27 implementation checkpoint — local evidence

- **Authority boundary:** all four mutations require an existing, current company-scoped grant owned by a `Platform` company, with the exact `platform-tender-operations` role and `tender.setup.manage` permission. The slice neither grants, delegates nor self-issues this permission. Protected Platform grant provisioning is an external dependency; no provisioning flow exists in this slice.
- **Surface delivered:** create/update/retire durable work fields; create immutable operator-supplied criteria documents; explicitly assign a current version to an exact Project + Work Field. Criteria documents are not seeded and no threshold, score maximum, or automatic Pass/Fail rule is calculated.
- **Red/green evidence:** `DB_CONNECTION=mysql DB_HOST=127.0.0.1 DB_PORT=3306 DB_DATABASE=blueprint_authority_tender_setup_20261027 DB_USERNAME=root DB_PASSWORD='' php artisan test tests/Feature/Tender/TenderSetupAdministrationTest.php` initially failed with expected `405` because the mutation routes did not exist; after implementation it passes **4 tests / 31 assertions**.
- **Regression evidence:** the same isolated MySQL schema ran `TenderSetupAdministrationTest`, `TenderPackagePublicationTest`, and `TenderPrequalificationSubmissionTest`: **33 tests / 274 assertions passed**. This covers inactive-field publication denial and prequalification gates in addition to the management slice.
- **Static/contract evidence:** scoped PHPStan passed with 0 errors; Pint passed; `npm run lint:openapi` passed all 9 public documents (one pre-existing foundation health 4XX warning); focused Tender/OpenAPI Node tests passed **28/28**; `git diff --check` passed.
- **Review state:** local implementation evidence only. Story and gate acceptance remain open for Seaf's review; no commit, push, merge, deployment, provider action or grant provisioning occurred.

## 2026-10-27 independent verification checkpoint

- Fresh verification corrected criteria-origin binding so a criteria version cannot be activated under a different Project + Work Field, and aligned the documented error response with the actual API envelope.
- Isolated MySQL regression suite: **81 tests / 663 assertions passed**. Focused OpenAPI tests and `npm test` passed; Redocly passed with a pre-existing Foundation health warning; PHPStan passed with 0 errors; Tender-scoped Pint and `git diff --check` passed.
- Full API formatting still reports only the pre-existing non-Tender import ordering in shared `apps/api/routes/api.php`; it was preserved.
- Protected Platform admin grant assignment, actual platform field/rubric values, dashboard administration UI, story/gate completion, and owner acceptance remain open.

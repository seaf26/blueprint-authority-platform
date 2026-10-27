# Verification

## Planning checkpoint — implementation not started

- Read-only evidence reviewed: the live `E-05` task record and approved BA-E13 source requirements in Notion.
- No production code, migrations, database state, provider configuration, browser interaction, commit, push, merge, or deployment occurred in this checkpoint.
- The selected behavior is deliberately limited to immutable minutes/action records and opaque reference storage. It does not claim legal signature validity, notifications, payment/acceptance effects, or a completed E-05/BA-E13 story.
- MySQL probe: the existing local service was reachable. Creation of the fresh task-specific database `blueprint_authority_mm_20261027_9f3c7a` was denied; a read-only `information_schema` query confirmed it is absent. No shared database, migration, credential, or stored configuration changed.
- Database-free contract RED/GREEN: `contracts/scripts/validate-site-meeting-minutes.test.mjs` first failed because its new fixture was absent, then passed after the Site meeting command/event schemas, fixture, and OpenAPI paths were added. The focused test validates issue and action-completion commands, canonical Site producer/event envelopes, opaque file/signature references, and the two intended mutation paths only.
- Node 22 verification passed: the focused meeting test (`1/1`), the existing Site contract suite (`32/32`), `node scripts/validate-site.mjs`, and `git diff --check`.
- **Next dependency:** access to a safely isolated disposable MySQL database for RED/GREEN persistence, transaction, authorization, and concurrency coverage. The known incomplete shared schema remains untouched.

## Independent verification — 2026-10-27 (contract slice)

- **Starting / ending revision:** `eacc924a9a18b895b1e87480dfb3854ac8e0a690` on `feature/dashboard-login-action-gates`; HEAD was unchanged. No commit, push, merge, deployment, provider change, browser action, MySQL action, or service start occurred.
- **Approved-boundary review:** commands carry only meeting/action facts and opaque FileVersion/account references. They do not accept issuer, completer, grant, company, project scope, signature method, legal-validity, acceptance, payment, penalty, or notification fields. The event schemas pin the existing committed envelope and canonical `site-contract` / `1.0.0` producer; OpenAPI states that stored signature/file references have no legal-signature effect.
- **Independent fix:** the two public paths had both referenced a shared `oneOf`, allowing the issue endpoint to accept the completion shape and vice versa. Split their OpenAPI request schemas into `IssueSiteMeetingMinutesCommand` and `CompleteSiteMeetingActionCommand`; the focused test now bundles the OpenAPI, validates each positive case, and proves each endpoint rejects the opposite command shape.
- **Independent fix:** minutes and action references had been generic business references, and the meeting event allowed crossed transition/source/result record types. Pin existing reference types to `site-meeting-minutes` and `site-meeting-action`, and make each transition require its matching source/result type. The focused test proves the contract rejects wrong command reference types and crossed event pairings; this adds no new behavior or authority assertion.
- **Scope check:** this worktree already contains unrelated user changes. The verifier changed only the BA-E13 Site OpenAPI/schema/test and this verification record; the accepted Site pins and shared event-envelope schema were not changed.

| Command | Independent result |
| --- | --- |
| `/opt/homebrew/opt/node@22/bin/node --test scripts/validate-site-meeting-minutes.test.mjs` | Passed: `1` test; validates command/event fixtures, opaque refs, bundled route bindings, wrong-ref rejection, and crossed-event rejection. |
| `/opt/homebrew/opt/node@22/bin/node --test scripts/validate-site.test.mjs` | Passed: `32` tests. |
| `/opt/homebrew/opt/node@22/bin/node scripts/validate-site.mjs` | Passed. |
| Node 22 JSON parse for `site-contracts.schema.json` | Passed. |
| Redocly lint for `openapi/phases/site.yaml` | Passed with no warnings. |
| `git diff --check` | Passed: no whitespace errors. |

## Remaining implementation and contract dependencies

- BA-E13’s required linked immutable follow-up/revision is not yet represented by a command/event schema or public path. Adding one would require an approved mapping for its required facts and exact linkage; no amendment semantics were invented here.
- There is no persistence, authorization, scoped read, idempotency receipt, audit, transaction, or outbox implementation behind these contracts. A clean isolated MySQL environment is required for RED/GREEN coverage of those authoritative paths; the shared incomplete schema was not touched.
- Seaf review remains pending. This contract slice does not mark BA-E13 or E-05 Done.

## Linked immutable follow-up contract — 2026-10-27

- Added `site.meeting.followup.issue` with a new minutes reference and an explicit `supersedesMinutesRef`. Its committed event uses the previous minutes reference as `source` and the new minutes reference as `result`, preserving the prior record without introducing a general amendment or overwrite operation.
- Added the matching Site OpenAPI path and fixture. Exact IDs in the fixture prove the link direction; schemas constrain both references to the meeting-minutes record type. The server must still verify that both versions exist in the same active Contract and reject reuse of the predecessor ID for the new result.
- Test-first: the expanded focused test failed before the schema, OpenAPI and fixture were added, then passed after implementation.
- Fresh verification on Node 22: `node --test scripts/validate-phase-integration.test.mjs scripts/validate-site-meeting-minutes.test.mjs scripts/validate-site-runtime-envelope.test.mjs scripts/validate-site.test.mjs` passed `42/42`, including the aggregate OpenAPI registration comparison. `node scripts/validate-site.mjs` passed. `node scripts/lint-openapi.mjs` passed for all 9 public documents (5 existing warnings in health/Tender schemas). `git diff --check` passed.
- Broader `npm test` completed with `396/398` passing. The two known failures are the unchanged accepted PL-01 source-pin/operation-reference checks for EV-TENDER/BA-T09 and EV-CONTRACTS/BA-M12; accepted coverage pins were not changed. This remains a repository gate failure and is not counted as passed.
- This is contract-only progress. No persistence, scoped authorization, receipt, audit, outbox, BFF, or dashboard implementation was added; those remain blocked on a safely isolated MySQL database.

## Implementation-environment re-check — 2026-10-27

- Re-inspected the current workcopy: branch `feature/dashboard-login-action-gates`, HEAD `eacc924a9a18b895b1e87480dfb3854ac8e0a690`; no commit, push, merge, deployment, or database mutation occurred.
- The `mysql` client is installed; neither `mysqld` nor `mariadbd` is on PATH. Docker is installed, but `docker info` exits `1` because its daemon is unavailable. PHP and Composer are available.
- The prior isolated-schema probe recorded above was denied by the configured database account; the incomplete shared test schema remains untouched. No SQLite fallback was used.
- **Unblocker:** provide access to a disposable MySQL schema or a running isolated MySQL service. After that, add and run the failing-first Site meeting persistence, current-scope authorization, idempotency, audit/outbox, and concurrency tests before implementing the repository/service/controller and then BFF/dashboard.

## Current API database-independent checks — 2026-10-27

- `composer run format:check` — passed.
- `composer run analyse` — passed with `0` PHPStan errors.
- `php artisan test tests/Unit` — passed: `24/24` tests and `49` assertions.
- These checks do not exercise Site meeting persistence, MySQL transactions, row locking, scoped authorization against current grants, or API/dashboard behavior. Those acceptance checks remain pending the isolated MySQL environment.

## Scoped read contract — 2026-10-27

- Added `GET /site/meeting-minutes/{meetingMinutesId}` to the Site and aggregate OpenAPI documents with authenticated `403` and concealed `404` responses and a typed read envelope.
- The projection contains only app-level identities and exact FileVersion IDs. `open` actions require empty completion evidence and null completion time; `completed` actions require at least one evidence version and a completion timestamp. The fixture and negative tests reject premature completion data and private storage keys.
- Test-first: the new read test failed because the schema was missing, then passed after adding the projection schema, path, and fixture.
- Checks after the addition: Site meeting/runtime/site contract tests passed `34/34`; Site validator passed; OpenAPI lint passed for 9 documents with the same 5 existing warnings; phase-integration tests passed `8/8`; full contracts suite completed `396/398` with only the previously recorded accepted EV-TENDER/BA-T09 and EV-CONTRACTS/BA-M12 coverage-pin mismatches. No accepted pins were edited.
- This remains contract-only. The API route, current-scope authorization, MySQL read repository, action completion write, audit/outbox, and dashboard are still not implemented or verified.
- Changed project artifacts: `contracts/schemas/site-contracts.schema.json`, `contracts/openapi/phases/site.yaml`, `contracts/openapi/v1.yaml`, `contracts/fixtures/site-meeting-minutes.fixture.json`, `contracts/scripts/validate-site-meeting-minutes.test.mjs`, and `specs/076-site-meeting-minutes/{spec,tasks,verification}.md`. The fixture, test, and spec files are task-local untracked files in this dirty workcopy; accepted coverage snapshots/pins remain unchanged.

## Completion evidence requirement — 2026-10-27

- The action-completion command now requires at least one exact `completionEvidenceFileVersionId` in both canonical JSON Schema and public OpenAPI. Test-first regression: the focused test failed because an empty array was accepted; after adding `minItems: 1`, the same test passed.
- Fresh checks: Node 22 meeting/runtime/Site/phase-integration tests passed `42/42`; Site validator passed; OpenAPI lint passed for all 9 public documents; `git diff --check` passed.
- The full `npm test` contracts suite remains `396/398`; the same two existing accepted PL-01 operation-reference pin checks for EV-TENDER/BA-T09 and EV-CONTRACTS/BA-M12 fail. This change does not edit those accepted pins.
- This tightens the contract only. Server-side validation must still confirm each FileVersion belongs to the action, project, contract and exact owner source before recording completion.

## Read-only environment and evidence audit — 2026-10-27

- Fresh read-only MySQL inventory found `blueprint_authority_platform_local` (73 tables) and `blueprint_authority_platform_test` (1 table). The test schema is incomplete and shared; neither schema was changed. No `mysqld`/`mariadbd` executable is installed and Docker's daemon is unavailable, so an isolated MySQL integration run is still not possible from this workcopy.
- Direct `node contracts/scripts/validate-pl-01-coverage.mjs` reports stale accepted evidence for EV-TENDER and EV-SITE file/fixture hashes and Tender, Contracts, and Site API-operation hashes. The errors originate in changed evidence artifacts in the existing dirty workcopy; accepted snapshot files were not edited. This audit does not rewrite or re-pin the accepted evidence.
- Runtime persistence remains unimplemented. The next safe implementation step is still to obtain an isolated disposable MySQL schema/service, then write failing-first tests for meeting-minute authorization, immutable follow-up revisions, idempotency, audit/outbox atomicity, and scoped reads before implementing runtime and dashboard behavior.

## Session-bound dashboard/BFF checkpoint — 2026-10-27

- Added server-only wrappers for the existing issue, scoped read, immutable follow-up, assigned-owner evidence upload, and assigned-owner completion API operations. Browser routes validate exact UUIDs and payload keys, use the existing opaque session plus same-origin CSRF checks, forward idempotency keys, reject a read projection whose Contract does not match the URL scope, map concealed records to `404`, and set `Cache-Control: private, no-store`.
- Added the Site-dashboard panel inside the adopted dashboard shell. It renders only a permitted server projection addressed by exact `contractId` and `meetingMinutesId`, exposes immutable issue/follow-up commands, and lets the API decide whether the current actor is the Resident Engineer or assigned action owner. Completion requires exact uploaded FileVersion IDs. It neither fabricates records/accounts nor asserts legal-signature validity, notifications, payments, approval, or physical-work acceptance.
- Deliberate limitation: the verified API has no general meeting collection or scoped account-options endpoint. The panel cannot discover records or participant/owner candidates, so it uses exact IDs supplied by the current URL/form and reports unavailable scope without sample data.
- Test-first: `apps/web/scripts/site-meeting-minutes-routes.test.mjs` initially failed because the BFF wrappers, routes, and dashboard panel did not exist; it passes after the implementation.
- Fresh checks from `apps/web`: focused meeting route test passed `3/3`; `npm run typecheck` passed; targeted Biome lint passed; `npm run test:foundation` passed `101/101`; `npm run build` passed and lists all five new BFF routes. Repository-wide `npm run lint` exited `0` but emitted existing nursery Tailwind-class-order warnings outside this slice; no unrelated warning was edited. `git diff --check` passed.
- This checkpoint does not mark BA-E13 or E-05 Done or Seaf-reviewed. It does not replace the isolated-MySQL requirement for authoritative API persistence, current-scope authorization, transaction/outbox, idempotency, and concurrency verification.

## Independent verification — 2026-10-27 (runtime/BFF slice)

- **Revision:** `eacc924a9a18b895b1e87480dfb3854ac8e0a690` on `feature/dashboard-login-action-gates`; no commit, push, merge, deployment, or production action occurred.
- **Independent fix:** the focused Site validator destructured and discarded each required `commandId` before validating a public OpenAPI request body. It now validates the actual documented command body, so the validator detects a missing command ID rather than creating a false regression. The targeted BFF adapter import order was also formatted with Biome.
- **Boundary review:** API services derive actor, timestamps, current Contract/handover and grant authority server-side; completion verifies the assigned account and exact owner-scoped FileVersions; BFF routes keep bearer tokens server-side, bind IDs to encoded path segments, check same-origin CSRF for every mutation, and reject a projection whose Contract differs from the URL. The dashboard deliberately has no meeting/account discovery and describes signature references as opaque with no legal-validity claim.
- **Isolated MySQL:** the direct PHP test invocation first used the repository PHPUnit XML, which overrides `DB_DATABASE` to the shared `blueprint_authority_platform_test` despite an environment prefix. It was not used again. A read-only inventory afterward found only its pre-recorded `migrations` table; without a pre-invocation snapshot, its exact before-state cannot be proven. The rerun used `--no-configuration` with explicit testing settings; `SELECT DATABASE()` confirmed `blueprint_authority_goal_20261027` and the focused test passed `3/3` with `44` assertions.

| Command | Independent result |
| --- | --- |
| Node 22 Site meeting/runtime/Site contract tests | Passed: `34/34`. |
| Node 22 `scripts/validate-site.mjs` | Passed. |
| `npm run lint:openapi` | Passed for 9 documents; same 5 pre-existing warnings outside this slice. |
| API targeted Pint | Passed for `MeetingMinutesWorkflowTest.php`. |
| `composer run analyse` | Passed: `0` PHPStan errors. |
| Isolated MySQL `MeetingMinutesWorkflowTest.php` | Passed: `3/3`, `44` assertions. |
| Web focused meeting route test | Passed: `3/3`. |
| `npm run test:foundation` | Passed: `101/101`. |
| `npm run typecheck` and `npm run build` | Passed. |
| Targeted Biome check | Passed after BFF import-order formatting. |
| `git diff --check` | Passed. |

- The full API `composer run format:check` remains non-green because the already-dirty shared `apps/api/routes/api.php` has import-order changes spanning unrelated modules; that file was not reformatted to avoid rewriting other work. BA-E13/E-05 remain review-pending and are not marked Done or owner-reviewed.

## Exact completed-action evidence delivery — 2026-10-27 (local evidence; not owner-accepted)

- Added `GET /api/v1/contracts/{contractId}/site/meeting-minutes/{meetingMinutesId}/actions/{actionId}/evidence/{fileVersionId}` and its Site/aggregate OpenAPI operation. The narrow service first reuses the current scoped meeting read, then rechecks the active/available Contract, completed current handover, exact minutes/action relationship, completed-action membership, and original immutable `site-meeting-action` FileVersion owner/business-version/project/Contract scope before obtaining bytes through ControlledEvidence's private delivery repository and object-store abstraction. Inaccessible, stale/revoked and foreign IDs are concealed; no storage locator, checksum, object version, presigned URL, token or unrelated evidence is returned.
- Site audit rows record stream start and a completion only when `fpassthru()` returns a real nonnegative integer. The authenticated Next BFF validates exact UUID path IDs and required private/no-store/nosniff attachment headers before proxying; the existing meeting panel now links only projected completed-action opaque FileVersion IDs.
- The focused real-MySQL regression was added before the route. Its first isolated invocation failed before application execution because the configured `blueprint_authority_app` account lacked access to `blueprint_authority_goal_20261027`, so an executable RED result is not claimed. A read-only DBngin root query confirmed the dedicated target and the explicit `--no-configuration` rerun passed. The test verifies private bytes/headers, start/completion audits, foreign-version concealment and revocation denial (`4 tests / 59 assertions`). No shared test schema was used.

| Check | Result |
| --- | --- |
| Isolated `MeetingMinutesWorkflowTest.php` with explicit DBngin root settings and `--no-configuration` | Passed: `4` tests / `59` assertions. |
| Targeted Pint and PHPStan for Site | Passed; PHPStan `0` errors. |
| `validate-site-meeting-minutes`, Site contract suite, Site validator | Passed: `1/1`, `32/32`, and validator passed. |
| OpenAPI lint | Passed for all nine documents; five pre-existing unrelated Foundation/Tender warnings only. |
| Focused Web meeting routes, Biome, typecheck | Passed: `3/3`; formatting/type checks passed. |
| Web foundation suite and production build | Passed: `101/101`; build includes the exact download route. |
| `git diff --check` | Passed. |

- The phase-integration Node wrapper did not provide a final result within this tool session and is not counted as passed. BA-E13/E-05 owner review, a safe meeting collection/account-options read, competing-write coverage and aggregate Site acceptance remain open. No story is marked Done; no commit, push, merge, deployment, provider activation or production/shared-schema change occurred.

## Fresh independent verification — 2026-10-27 (completed-action evidence download)

- **Revision:** started and ended on `feature/dashboard-login-action-gates` at `eacc924a9a18b895b1e87480dfb3854ac8e0a690`. The worktree is extensively dirty from other accepted and in-progress work; this verification did not reset, reformat, re-pin, commit, push, merge, deploy, publish, activate a provider, or alter either `blueprint_authority_platform_test` or `blueprint_authority_platform_local`.
- **Independent finding and fix:** `findOriginalVersionForOwner()` intentionally allows a `NULL` Contract scope as a broad owner lookup. The Site action-completion and evidence-download path used it, so a FileVersion otherwise matching the action/owner/version but not bound to the current Contract could be recorded as completion evidence. Added an explicit `findOriginalVersionForExactOwnerScope()` query requiring exact project, uploader company, `scope_company_id`, Contract, `site-meeting-action` record ID, business version, immutable-original lifecycle and no replacement. The completion and download services use this narrow query; the broad existing lookup remains unchanged for its other callers.
- **RED/GREEN evidence:** a real endpoint regression inserts one synthetic immutable action FileVersion with no `scope_contract_id`, then asks the assigned actor to complete the action. Before the narrow lookup, the focused isolated test returned `201 Created`; after it, the documented `409 VERSION_CONFLICT` is returned and no completion or outbox message is created. The completed download remains guarded by the same exact query.
- **Authorization and delivery review:** the download first executes the current scoped meeting read (current account, active Site Contract, completed current handover and current Execution grant), binds the projection to the route Contract, then confirms exact minutes/action membership, completed state, evidence-list membership and immutable FileVersion ownership before opening a ControlledEvidence private object stream. Wrong Contract/action/version and revoked scope remain concealed on the download route. Only a successful stream produces its completed audit; bytes, object locator/version, checksum, storage key and public URL are not exposed. The route is UUID-bound.
- **BFF/dashboard review:** the GET adapter requires the opaque server session and validates all four UUIDs before calling the API with `cache: no-store` and bearer credentials held server-side. It accepts only a private no-store octet stream with safe attachment/no-sniff headers; the browser response is likewise private/no-store. CSRF and exact-origin checks remain on the mutation routes; the read-only download does not accept browser-supplied authority. The dashboard creates download links only from completed-action FileVersion IDs in the authorised projection. The aggregate OpenAPI path is registered in both `phases/site.yaml` and `v1.yaml`.

| Check | Result |
| --- | --- |
| `SELECT DATABASE()` with DBngin root | Passed: `blueprint_authority_goal_20261027` before the focused PHPUnit command. |
| Explicit isolated `./vendor/bin/phpunit --no-configuration tests/Feature/Site/MeetingMinutesWorkflowTest.php` | Passed: `5 tests / 64 assertions`. A first invocation without an APP_KEY stopped before application setup; the recorded RED then ran with a disposable synthetic key and showed the expected `201` regression before the fix. |
| Targeted Pint; `composer run analyse` | Passed; PHPStan `0` errors. |
| Node 22 Site meeting + Site contract tests; Site validator | Passed: `33/33`; validator passed. |
| All-nine-document OpenAPI lint | Passed with the same five existing Foundation/Tender warnings. |
| Focused BFF test, lint-only Biome, typecheck, production build | Passed: `3/3`; Biome lint passed; typecheck and build passed, including the exact download route. |
| `git diff --check` | Passed. |

- **Limitations kept open:** `validate-phase-integration.test.mjs` emitted TAP initialization but no final result within the 30-second capture, so aggregate phase-integration is unverified, not passed. Full Biome `check` reports pre-existing formatter drift in the already-dirty shared `dashboard-data.mjs`; lint-only for the exact BFF/download/UI files passed and that file was not reformatted. Competing-write coverage, safe meeting collection/account-options reads, broader Site integration, and Seaf review remain pending. BA-E13 and E-05 are not marked Done or owner-reviewed.

## SITE-PHPSTAN-TEST-TYPES-01 — verification (2026-10-27)

- **Revision / scope:** `eacc924a9a18b895b1e87480dfb3854ac8e0a690` on the existing dirty `feature/dashboard-login-action-gates` worktree. Changed only the two untracked target feature tests and the untracked `specs/076-site-meeting-minutes` task/verification records. No production behavior, assertion, accepted pin, branch, schema, AGENTS file, commit, push, merge, deployment, or shared-schema setting changed.
- **Baseline:** `composer analyse --no-interaction` passed because the repository `phpstan.neon` analyses only `app/`. Explicit test analysis, `./vendor/bin/phpstan analyse tests/Feature/Contracts/ExecutionAppointmentLookupTest.php tests/Feature/Site/MeetingMinutesWorkflowTest.php --memory-limit=1G --error-format=raw`, reported exactly six findings: four missing iterable value types on the parallel-command helpers, an always-true negated `reaped` guard, and the unparameterized `TestResponse` return in `issueMinutes()`.
- **Correction:** declared the helper's `int|list<int>` actor input and `list<mixed>` leading arguments, removed the stale inferred `reaped: false` flag, and made cleanup use `pcntl_waitpid(..., WNOHANG)` before terminating only an unreaped worker. Parameterized the meeting helper response as `TestResponse<\\Symfony\\Component\\HttpFoundation\\Response>`. No test assertions were changed.
- **Static checks:** both `composer analyse --no-interaction` and the explicit two-file PHPStan command passed with `0` errors. `vendor/bin/pint --test tests/Feature/Contracts/ExecutionAppointmentLookupTest.php tests/Feature/Site/MeetingMinutesWorkflowTest.php` did not pass: Pint reports pre-existing formatting drift across `MeetingMinutesWorkflowTest.php` (`class_definition`, `fully_qualified_strict_types`, `unary_operator_spaces`, `braces_position`, `not_operator_with_successor_space`, `single_line_empty_body`, and `ordered_imports`). It was not auto-formatted because that would exceed the requested minimal type-only scope.
- **Isolated MySQL checks:** before each PHPUnit command, `mysql --protocol=tcp --host=127.0.0.1 --port=3306 --user=root --database=blueprint_authority_goal_20261027 --batch --skip-column-names --execute='SELECT DATABASE();'` returned `blueprint_authority_goal_20261027`. With explicit `APP_ENV=testing`, disposable synthetic `APP_KEY`, and root DB settings plus `--no-configuration`, `tests/Feature/Site/MeetingMinutesWorkflowTest.php` passed `5 tests / 64 assertions`; `ExecutionAppointmentLookupTest.php --filter test_concurrent_site_first_claim_commits_only_one_claim_audit_and_outbox_event` passed `1 test / 17 assertions`. An initial no-configuration meeting invocation without an `APP_KEY` failed before application setup (`0` assertions) and is not counted as a test pass.
- **Remaining:** the optional complete `tests/Feature/Site` suite was not run after the focused isolated coverage; BA-E13/E-05 and all Site stories remain review pending.

## Fresh independent verification — SITE-PHPSTAN-TEST-TYPES-01 (2026-10-27)

- **Target / scope:** verified `feature/dashboard-login-action-gates` at `eacc924a9a18b895b1e87480dfb3854ac8e0a690`. The declared PHPStan slice remains limited to `ExecutionAppointmentLookupTest.php`, `MeetingMinutesWorkflowTest.php`, and these `tasks.md` / `verification.md` records; all four are untracked task-local files in this already-dirty worktree. This verification appended this evidence only. No production code, shared or production schema, branch, commit, push, merge, deployment, or configuration was changed.
- **Static analysis:** explicit `./vendor/bin/phpstan analyse --memory-limit=1G tests/Feature/Contracts/ExecutionAppointmentLookupTest.php tests/Feature/Site/MeetingMinutesWorkflowTest.php` passed with `0` errors. `composer run analyse` also passed with `0` errors.
- **Isolated MySQL:** before each PHPUnit process, an explicit root connection selected `blueprint_authority_goal_20261027` and `SELECT DATABASE()` returned that exact name. With `APP_ENV=testing`, a disposable synthetic `APP_KEY`, `DB_CONNECTION=mysql`, root credentials, and `--no-configuration`, `MeetingMinutesWorkflowTest.php` passed `5 tests / 64 assertions`. The two real claim-race cases in `ExecutionAppointmentLookupTest.php` passed `2 tests / 34 assertions`: same-actor first claim and distinct eligible engineers competing for the same claim. PHPUnit XML defaults and `blueprint_authority_platform_test` were not used.
- **Formatting / whitespace:** targeted Pint remains red for `MeetingMinutesWorkflowTest.php` (`class_definition`, `fully_qualified_strict_types`, `unary_operator_spaces`, `braces_position`, `not_operator_with_successor_space`, `single_line_empty_body`, and `ordered_imports`). No full-file rewrite was made because it is outside this type-only slice. `git diff --check` passed with no whitespace errors.
- **Status:** this evidence does not mark SITE-PHPSTAN-TEST-TYPES-01, BA-E13, E-05, or any Site story Done. Owner review remains pending.

## SITE-MEETING-MINUTES-HISTORY-01 — verification (2026-10-27)

- **Revision / scope:** started from `eacc924a9a18b895b1e87480dfb3854ac8e0a690` on the existing dirty `feature/dashboard-login-action-gates` worktree. Added only an exact Contract-scoped Site meeting-history collection, its published summary contract, session BFF adapter/route, and persisted dashboard reopen history. No migration, manual database reset, provider change, grant change, commit, push, merge, deployment, signature, notification, payment, acceptance, directory/options, or action-completion behavior was added.
- **TDD:** the allowed history feature test was written first and failed `404` against the absent route; after the API implementation it passed. The history contract/BFF test then failed on the missing envelope/BFF function/route and passed after implementation. The dashboard-source test failed for missing history/reopen behavior and passed after the history card was added.
- **Authorization/output review:** API resolves the current account, exact active Site Contract, completed current handover, Contract-grant scope and current execution appointment before it queries Site meeting rows. It filters to the current Contract business version and conceals unavailable/wrong/revoked scope as `404`. The summary has only opaque minute refs, exact Contract ID, meeting type/date, issuance time and optional predecessor ref. The BFF parses every upstream item and returns a newly constructed six-field allowlist, never upstream participant, account, action, issued-file, signature, evidence, object, or storage fields.

| Check | Result |
| --- | --- |
| Root-selected MySQL database before PHPUnit | `SELECT DATABASE()` returned `blueprint_authority_goal_20261027`. |
| Explicit isolated `./vendor/bin/phpunit --no-configuration tests/Feature/Site/MeetingMinutesWorkflowTest.php` | Passed: `6 tests / 78 assertions` with `APP_ENV=testing`, synthetic `APP_KEY`, `DB_CONNECTION=mysql`, `127.0.0.1:3306`, database `blueprint_authority_goal_20261027`, and root/no password. PHPUnit XML defaults and SQLite were not used. |
| Targeted API Pint; `composer analyse --no-interaction` | Passed; PHPStan reported `0` errors. |
| Node 22 Site contract/runtime tests | Passed: `34/34`, including the history fixture/schema/OpenAPI test. |
| Node 22 `scripts/validate-site.mjs` | Passed. |
| Node 22 `scripts/lint-openapi.mjs` | Passed for all nine public documents; it emitted five existing Foundation/Tender warnings. |
| Focused BFF/dashboard history route test | Passed: `3/3`. |
| Targeted Biome lint for six touched web files | Passed. |
| Next typecheck and production build | Passed; build lists `/api/contracts/[contractId]/site-meeting-minutes/history`. |
| Repository-wide `npm run lint` | Not green: it reported 13 warnings and 610 infos in unrelated current-worktree Tailwind-class-order files; no unrelated formatting was changed. |
| `git diff --check` | Passed. |

- **Remaining:** this does not mark BA-E13, E-05, or SITE-MEETING-MINUTES-HISTORY-01 Done. Owner review, broader Site integration, and competing-write coverage remain pending. The global Biome diagnostics require separately scoped cleanup; no full clean web lint claim is made.

## Fresh independent verification — SITE-MEETING-MINUTES-HISTORY-01 (2026-10-27)

- **Scope/review:** independently inspected the exact collection only. It resolves the current account, exact active Site Contract, completed current handover, current `site.meeting.read` Contract grant, and current Execution appointment before the Site summary query. The repository selects summary columns only; the service filters records to the current Contract business version and returns concealed `404` responses for unavailable, foreign, or revoked scope. The collection adds no participant/account/options directory or workflow mutation.
- **BFF/dashboard review:** the server-only adapter retains bearer credentials, binds the opaque session handle, validates the Contract UUID, and rebuilds each upstream item as a six-field allowlist whose Contract ID must equal the route Contract. The GET response is private/no-store; mutation routes retain trusted-origin plus CSRF checks. The dashboard loads only this projected history and reopens a record only from the returned opaque minute reference.
- **Fresh isolated MySQL evidence:** the root MySQL query returned `blueprint_authority_goal_20261027` immediately before an explicit `APP_ENV=testing`, synthetic-`APP_KEY`, MySQL-root `./vendor/bin/phpunit --no-configuration tests/Feature/Site/MeetingMinutesWorkflowTest.php` run. The result was `6 tests / 78 assertions`; no PHPUnit XML defaults, SQLite, migration/reset command, or shared schema was selected manually.

| Check | Result |
| --- | --- |
| Node 22 Site meeting/runtime/Site contract tests | Passed: `34/34`. |
| Node 22 `scripts/validate-site.mjs` | Passed. |
| `npm run lint:openapi` | Passed for nine documents; the same five Foundation/Tender warnings remain outside this slice. |
| Focused BFF/dashboard history route test | Passed: `3/3`. |
| Targeted Biome lint | Passed for the history BFF/UI files. |
| `composer run analyse --no-interaction` | Passed: `0` PHPStan errors. |
| Targeted Pint | Not green only for existing full-file formatting drift in `MeetingMinutesWorkflowTest.php` (`class_definition`, `fully_qualified_strict_types`, `unary_operator_spaces`, `braces_position`, `not_operator_with_successor_space`, `single_line_empty_body`, `ordered_imports`); it was not reformatted because it would rewrite shared unrelated work. |
| Next typecheck and production build | Passed; the build lists `/api/contracts/[contractId]/site-meeting-minutes/history`. |
| `git diff --check` plus task-file no-index whitespace checks | Passed. |

- **Status/limits:** no task-scope behavioral defect was found and no production code was changed by this verification. No commit, push, merge, deploy, schema/grant change, or BA-E13/E-05 state change occurred. Owner review, competing-write coverage, broader Site integration, and the absence of any safe meeting-account/options endpoint remain open.

## Fresh independent verification — issued-file Contract scope (2026-10-27)

- **Revision / boundary:** verified `feature/dashboard-login-action-gates` at `eacc924a9a18b895b1e87480dfb3854ac8e0a690` in its already-dirty state. This review covered the Site meeting-minutes slice only, not the separate Site inspection-request workflow. No commit, push, merge, deploy, provider action, manual schema reset/drop, `migrate:fresh`, or pre-existing-data deletion occurred. The configured `blueprint_authority_platform_test` database was used only by the focused test's normal `DatabaseMigrations` lifecycle.
- **Confirmed finding and root cause:** `IssueSiteMeetingMinutes::issuedFilesAreExact()` called `findOriginalVersionForOwner()`. That shared lookup intentionally accepts a `NULL` `scope_contract_id` even when a Contract argument is supplied. An otherwise matching Site-meeting-minutes FileVersion without the current Contract scope could therefore be persisted in issued minutes.
- **RED/GREEN:** the endpoint regression inserts a synthetic immutable Site meeting-minutes FileVersion with matching issuer, company, project, owner and version but `scope_contract_id = NULL`. Before the fix, issue returned `201 Created` instead of the expected `409`. The service now uses `findOriginalVersionForExactOwnerScope()` for issued files, requiring exact project, uploader company, scope company, Contract, owner record, business version and immutable-original state. The regression now returns `409 VERSION_CONFLICT`, with zero `site_meeting_minutes` and zero outbox rows for the attempted minutes reference.

| Check | Result |
| --- | --- |
| Read-only MySQL target check | `SELECT DATABASE()` returned `blueprint_authority_platform_test` immediately before each PHPUnit invocation. |
| RED regression | `tests/Feature/Site/MeetingMinutesWorkflowTest.php --filter test_issuing_minutes_rejects_an_otherwise_matching_issued_file_without_the_current_contract_scope` failed as expected: received `201` where `409` was required. |
| GREEN regression | The same explicit MySQL `--no-configuration` PHPUnit command passed: `1` test / `4` assertions. |
| Focused MySQL suite | Explicit MySQL `--no-configuration` `MeetingMinutesWorkflowTest.php` passed: `8` tests / `102` assertions. |
| Targeted Pint | `vendor/bin/pint --test app/Modules/Site/Services/IssueSiteMeetingMinutes.php tests/Feature/Site/MeetingMinutesWorkflowTest.php` passed. |
| PHPStan | `composer run analyse --no-interaction` and explicit PHPStan for the changed service and focused test both passed with `0` errors. |
| Meeting contracts | Node 22 Site meeting/runtime/Site contract checks passed: `34/34`; `validate-site.mjs` passed. |
| Meeting BFF/dashboard routes | Node 22 `site-meeting-minutes-routes.test.mjs` passed: `3/3`. |
| Whitespace | `git diff --check` passed; no-index checks for the untracked service and feature test emitted no whitespace diagnostics. |

- **Non-slice check result:** aggregate `npm run lint:openapi` is currently red with two Site NCR/inspection upload path-parameter errors (`recordId` unused and missing `fileVersionId`) plus five unrelated Foundation/Tender warnings. This verification did not alter or assess that excluded inspection workflow, so it is not counted as a meeting-minutes pass.
- **Status:** BA-E13/E-05 and all Site work remain owner-review pending. No task is marked Done.

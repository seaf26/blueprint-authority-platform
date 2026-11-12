# Verification

## D-05 CEO signer-overlap capability projection — 2026-11-12 (source update; not run)

- The CEO decision queue and exact revision-history projection now suppress both action flags when the current CEO customer account is the exact revision's technical signer. The item and history remain visible under their existing project/discipline read scopes. A distinct CEO remains actionable. The existing command authorization and in-transaction separation-of-duties check were not changed.
- Added API and Web regression sources for signer overlap and retained the separate CEO actionable assertions. The Web projection accepts both capability flags as false and conditionally renders actions. Versions, scope, localization, and OpenAPI shapes are unchanged. No tests, lint, typecheck, build, database, browser, or contract-validation checks were run; only syntax parsing and `git diff --check` are allowed for this checkpoint. D-05 remains open pending the bulk pass, independent review, and Owner acceptance.

## D-05 issued Design transmittal snapshot protection — 2026-11-12 (source update; not run)

- Current Design issuance already bound a numbered transmittal to exact revision/FileVersion references, but the issued database row could still be updated or deleted outside the command path. A new persistence guard blocks both mutations after `sent`; Owner receipt and reviewer assignment continue in separate receipt/assignment rows. No freeze, appointment, approval, or review rule changed.
- The focused Design API regression source now asserts that issue succeeds and subsequent direct snapshot update/delete are denied. API/MySQL tests, migration validation, formatting, and analysis were not run. D-05 remains review pending; Owner acceptance and the previously recorded independent/MySQL evidence gates remain open.

## D-05 / BA-D11 readable decision-history checkpoint — 2026-11-12 (source update; not run)

- The scoped Design revision-history response now reads immutable technical sign-off and CEO decision facts by exact project, drawing, and revision IDs. It exposes signer/decider identities, source/result versions, record IDs, timestamps, decision, and rejection reason; pending reservations return empty history. The localized EN/AR revision page presents those facts inline. No authority, appointment, decision, or external-notification behavior changed.
- Added API and BFF regression sources plus the OpenAPI shape. The strict BFF also fails closed unless sign-off and CEO facts form the exact consecutive business/record-version chain, terminate at the revision's current versions, and agree with current pending/approved/rejected/frozen status. Earlier lifecycle states require empty decision history. Tests, formatter, analyzer, browser, contract validation, and builds were not run locally by instruction. D-05 remains review pending; the decision history display does not add a CEO queue or send external email. Existing MySQL/concurrency and Owner acceptance gates remain open.

## Implemented in the local workcopy

- Freeze an exact discipline package as the Owner CEO or appointed Consultant Project Director, with current scoped grant and role checks.
- Evaluate the server-owned register: current drawing revisions must be approved and bound to controlled FileVersion IDs; all Major comments must be Closed.
- Return blocker references without mutation when requirements fail.
- Persist frozen package state, immutable revision snapshot, idempotency receipt, audit row, and transactional outbox event in one MySQL-compatible database transaction.
- Lock frozen discipline membership against new drawing registration and revision reservation/evidence attachment or upload.
- Derive scoped tender readiness from all five current package snapshots. Read requires access to every Design discipline; the read projection rechecks current register/comment facts against each snapshot and fails closed if they drift.
- Add the freeze/readiness API paths to the Design and aggregate OpenAPI documents.

## Local checks

- `composer test`: 161 tests passed, 976 assertions.
- `composer analyse`: passed, 0 errors.
- `composer format:check`: passed.
- `node scripts/validate-contracts.mjs`: passed.
- `node --test scripts/validate-contracts.test.mjs`: 360 tests passed.
- `node scripts/lint-openapi.mjs`: 9 documents passed. One existing warning remains for the health endpoint lacking a 4xx response.
- SQLite `migrate:fresh`, rollback of migration 146, and reapply: passed using an isolated temporary file database.
- `git diff --check`: passed.

## Still open

- Formal unfreeze remains deferred because the runtime Tender publication source is not implemented; its existence cannot be checked authoritatively yet.
- Tender publication must recheck all five current freeze references at its own commit boundary; this slice only provides the readiness read projection.
- Dashboard freeze/readiness workflow and Owner review remain open.
- Tests use SQLite; MySQL integration and concurrency testing remain open.
- No deployment, merge, provider activation, or real payment was performed.

## D-05 / BA-D13 partial formal-unfreeze checkpoint — 2026-10-26

**Status:** Implemented locally on `feature/dashboard-login-action-gates` from baseline `eacc924a9a18b895b1e87480dfb3854ac8e0a690`; **D-05 remains partial**. No commit, push, merge, deployment, provider activation, or production data change occurred.

### Delivered slice

- Adds a distinct `design.discipline.unfreeze` command and authenticated route. It requires a current `owner-ceo` grant scoped to the exact project, uses the existing action execution guard, and applies start-inclusive/end-exclusive grant validity through Identity Access. No BA-D13-specific distinct-freezer rule is applied.
- Requires a nonblank trimmed reason of at most 2,000 characters plus current package business/concurrency versions. Command IDs are bound to actor and request fingerprint; matching replay returns the prior committed result and material reuse conflicts.
- Recovers a duplicate global Design command-receipt insertion after the transaction rolls back, resolving it as the same replay or `COMMAND_ID_REUSED` rather than surfacing a database error. The regression covers reuse across two different package IDs; an actual concurrent writer race remains for the MySQL gate.
- Adds a Design-owned `design_discipline_unfreezes` history table linked to the immutable prior freeze. Package reopen, history, command receipt, audit, and outbox event commit in one transaction. Existing `design_discipline_freezes` rows are never mutated.
- Adds SQLite/MySQL `BEFORE UPDATE` and `BEFORE DELETE` triggers for `design_discipline_freezes`. The rollback removes those triggers before the prior Design-freeze migration can drop the table; foreign keys remain restrictive, so no runtime cascade can erase a freeze history row.
- Confirms Tender publication continues to call the all-five Design readiness read under its publication transaction locks. After an unfreeze, a new Tender publication is blocked while a published Tender package retains all five original Design pin rows. This proves persistence, not runtime read access.
- Adds the OpenAPI/schema/fixture contract surfaces and a reasoned dashboard action via server session, CSRF, and readiness refresh. The dashboard retains an unfreeze command ID for the exact same project/package/version/reason intent across network and 5xx outcomes, and rotates it after a terminal response or changed intent.

### Verification evidence

- `php artisan test tests/Unit tests/Feature/Foundation tests/Feature/IdentityAccess tests/Feature/Projects tests/Feature/ControlledEvidence`: passed — 94 tests, 306 assertions.
- `php artisan test tests/Feature/Design tests/Feature/Tender`: passed — 85 tests, 791 assertions. Includes same-actor allowed Owner CEO unfreeze, wrong role/company/project, expired and not-yet-active grant, missing reason, stale version, replay conflict, cross-package command-ID reuse, direct immutable-freeze update/delete denials, preserved Tender pin rows, and blocked new Tender publication.
- `php artisan test tests/Feature/ExampleTest.php tests/Feature/PassportGrantFlowTest.php`: passed — 7 tests, 37 assertions.
- `composer run format:check`: passed. `composer run analyse`: passed with 0 errors.
- Isolated SQLite `migrate`, rollback/reapply of `2026_10_26_110000_create_design_discipline_unfreezes_table.php`, and rollback/reapply of `2026_10_26_120000_add_design_discipline_freeze_immutability_triggers.php`: passed. SQLite does not verify MySQL lock ordering, deadlock handling, trigger syntax, or real concurrent writer behaviour.
- `node contracts/scripts/validate-design.mjs`: passed. `node --test contracts/scripts/validate-design.test.mjs`: passed — 26 tests. `node contracts/scripts/lint-openapi.mjs`: passed for 9 documents; the pre-existing health-operation 4xx warning and Node 20 deprecation warning remain.
- `npm run test:foundation`: passed — 35 tests. Scoped Biome lint for every owned web file passed; `npm run typecheck` and `npm run build` passed.
- Full `npm run lint` remains red on 607 unrelated pre-existing Tailwind class-order diagnostics outside this slice; no unrelated files were changed to suppress them.
- `node contracts/scripts/validate-contracts.mjs` remains red only on the review-blocked Tender PL-01 evidence-pin findings `EV-TENDER/BA-T09#1`, `#3`, and `#4`. The candidate changed `contracts/openapi/phases/tender.yaml` with an explicitly proposed route; refreshing these sealed whole-file pins requires independent review and was intentionally not done. `git diff --check` passed.

### Remaining dependencies

- Run this slice against the configured disposable MySQL service in `docker-compose.foundation.yml` to verify InnoDB lock ordering, duplicate-key collision recovery, and concurrent writer behaviour. Docker Compose and the MySQL client are installed locally, but the Docker daemon is unavailable and `apps/api/.env` is absent, so no MySQL test or concurrency claim was made.
- The Tender OpenAPI read operations are explicitly proposed and the runtime has no matching read route or approved exact grant/response vocabulary for historic Tender snapshots. This slice therefore does not claim that a previously published pin is runtime-readable after unfreeze; that acceptance item remains open.
- Fresh independent verification and Seaf's review remain required; this checkpoint does not mark D-05 complete.

## DESIGN-FREEZE-G1-DASHBOARD-01 checkpoint — 2026-10-27

**Revision/environment:** `eacc924a9a18b895b1e87480dfb3854ac8e0a690` on the existing dirty `feature/dashboard-login-action-gates` workcopy. Pre-existing tracked and untracked work was preserved. No commit, push, merge, deployment, migration, grant change, or schema reset occurred.

**Dashboard/BFF behavior under review:** the Design dashboard reads the existing scoped `tender-readiness` API through the server-held session, renders exactly the five server-returned package states, exposes Freeze only when the server projection lists that discipline as eligible, posts through the same-origin CSRF-protected BFF, renders returned freeze blockers, and calls `router.refresh()` only after a confirmed frozen response. It does not calculate readiness in the browser. The BFF now fails closed if a malformed upstream projection claims ready while listing G1 blockers, has an inconsistent frozen-reference count, or reports an unfrozen package as non-missing.

**TDD evidence:**

- RED: `node --test scripts/dashboard-data.test.mjs` initially failed the new contradictory five-discipline G1 readiness test: expected `{ status: "unavailable" }`, received `status: "ready"` with all five disciplines in `missing`.
- GREEN: after the minimal BFF projection-consistency check, `node --test scripts/dashboard-data.test.mjs && node --test scripts/design-freeze-action.test.mjs` passed: 89/89 dashboard-data and 3/3 freeze-action tests.

**Fresh checks:**

- `node scripts/validate-design.mjs && node --test scripts/validate-design.test.mjs && node scripts/lint-openapi.mjs` passed: Design validator passed, 26/26 contract tests passed, and OpenAPI lint completed valid. It retained five existing warnings (one Foundation health 4xx response and four Tender schema-property warnings) plus the Node 20 deprecation notice.
- `npm run test:foundation` passed: 104/104 tests, including five-discipline readiness, concealed access, CSRF, server-session, server blocker, and confirmed-refresh coverage.
- `vendor/bin/pint --test app/Modules/Design/Http/Controllers/FreezeDesignDisciplineController.php app/Modules/Design/Http/Controllers/DesignTenderReadinessController.php app/Modules/Design/Services/DesignDisciplineFreezeService.php tests/Feature/Design/DesignTransmittalTest.php && composer run analyse` passed; PHPStan reported 0 errors.
- `npx biome lint` over the seven changed Design BFF/dashboard/test files passed with no fixes.
- `npm run typecheck && npm run build` passed; Next.js generated route types, TypeScript passed, and the production build completed.
- `git diff --check`, plus no-index whitespace checks over the untracked Design dashboard/BFF/task files, passed.

**Known blocked/remaining checks:**

- `composer run format:check` remains red before reaching the task-owned files because pre-existing dirty `routes/api.php` and `tests/Feature/Site/MeetingMinutesWorkflowTest.php` require Pint fixes. They were not changed for this Design task.
- The required focused Design MySQL PHPUnit run was not executed. A read-only `SELECT DATABASE()` against `127.0.0.1:3306` returned `blueprint_authority_goal_20261027`, but its `migrations` table had no registered migrations. `DesignTransmittalTest` uses `RefreshDatabase`, so running it would migrate/reset that explicitly protected schema; this task did not do so. Real MySQL locking/concurrency evidence therefore remains open.
- Fresh independent verification and Seaf review remain required. This checkpoint does not mark BA-D05, BA-D13, G1, or Owner acceptance complete.

## DESIGN-FREEZE-G1-DASHBOARD-01 independent verification — 2026-10-27

**Environment/scope:** Independent review on `eacc924a9a18b895b1e87480dfb3854ac8e0a690`, branch `feature/dashboard-login-action-gates`, in the same already-dirty workcopy. The review was limited to the Design readiness dashboard/BFF path, its focused tests, the relevant Design controller/service read paths, and this record. No commit, push, merge, deployment, grant change, migration, schema reset, server workflow, or accepted evidence/Tender-pin change occurred.

**Confirmed and corrected finding:** The readiness BFF previously checked only the count of `freezeRefs`. It could therefore accept a projection whose five frozen references named packages other than the five displayed server packages. A regression first demonstrated that malformed result as `status: "ready"`; the BFF now validates every opaque reference and included revision, requires exactly one reference for each non-missing discipline, and binds its package ID and business version to the displayed frozen package. The regression now fails closed as `status: "unavailable"`.

**Independent review observations:**

- The browser renders only the parsed, ordered server five-discipline projection and its server-returned freeze/unfreeze eligibility; it does not derive readiness. Invalid, concealed, contradictory, duplicate, unbound, or malformed projections become unavailable/inaccessible rather than rendering a partial readiness state.
- Freeze/unfreeze posts remain same-origin and require the double-submit CSRF token plus an opaque server-session cookie. The BFF sends the current server-held bearer credential upstream; neither credentials nor private evidence locations enter the client result.
- The dashboard sends exact opaque package/version IDs, displays validated server blocker fields safely, and refreshes only after a confirmed freeze/unfreeze response (also refreshing conflict state). The reviewed server service applies the action guard and re-reads the current actor and scoped authority inside its transaction; this is source-level review only, not a fresh database-backed API execution claim.

**Commands run:**

- `node --test scripts/dashboard-data.test.mjs`: initially RED for the new unbound `freezeRefs` regression (89 passed, 1 expected failure); after the focused fix, 90/90 passed. `node --test scripts/design-freeze-action.test.mjs`: 3/3 passed.
- `node scripts/validate-design.mjs && node --test scripts/validate-design.test.mjs && node scripts/lint-openapi.mjs`: passed; Design validation passed, 26/26 contract tests passed, and all 9 public OpenAPI documents validated. Lint retained the existing Foundation health 4xx and Tender proposed-schema warnings, plus Node 20 deprecation warnings.
- `npm run test:foundation`: 105/105 passed. `npx biome lint` over the six focused Design dashboard/BFF/action files passed. `npm run typecheck` and `npm run build` passed.
- `vendor/bin/pint --test` over the focused Design controller/service files passed. `composer run analyse` passed with 0 errors. `git diff --check` passed.

**Deliberately unrun API behavior check:** No PHPUnit/`RefreshDatabase` Design test was run. The configured database is `blueprint_authority_goal_20261027` with no migration state; running the focused Design feature tests would reset/migrate that protected schema, which is explicitly disallowed for this checkpoint. As a result, fresh database-backed assertions of current actor authority, transactionality, or immutable Tender pins remain unverified here; prior evidence is not reasserted as new evidence.

**Status:** BA-D05, BA-D13, and G1 remain **review pending**. Owner review and a separately configured disposable MySQL verification environment remain required.

## Current MySQL Design/Tender verification checkpoint — 2026-10-27

- **Database:** focused API feature suite used the configured local MySQL test database; no SQLite substitution or application-database reset was used.
- **API:** `php artisan test tests/Feature/Design tests/Feature/Tender` passed — 148 tests, 1,302 assertions.
- **Static checks:** Pint passed for the Design/Tender modules and their focused tests. PHPStan passed on `app/Modules/Design app/Modules/Tender` with 0 errors. A broader analysis that included older tests found four test-only type diagnostics; that broader command is not represented as passing.
- **Contracts:** Site tests passed 33/33; Tender/site focused contract batch passed 65/65 after the OpenAPI regressions were added. Site validator passed. OpenAPI lint passed for nine documents with one existing Foundation health 4xx warning; the four Tender schema warnings were corrected.
- **Web:** the preceding Design dashboard checkpoint records passing foundation tests, targeted Biome, typecheck, and production build. Those checks were not rerun for this contract-only checkpoint.
- **Worktree:** `git diff --check` passed. No accepted evidence pins, stories, or release gates were changed to Done.

**Status remains review pending:** this evidence does not constitute Owner review, final acceptance, or deployment readiness. Historic Tender reads and the accepted evidence-pin inventory remain open.

## Current-checkout MySQL follow-up — 2026-11-05

- Serial MySQL freeze/publication regressions passed: 4 tests / 94 assertions. Coverage includes exact Owner CEO freeze, all-five readiness, scoped reasoned unfreeze, immutable prior freeze history, and blocking a new publication after unfreeze while preserving an already-published Tender pin.
- Added a section-scope stale-freeze regression. A Section Tender is rejected when Architectural's current revision no longer matches its freeze; no Tender package, file pin, freeze pin, command receipt, audit, or outbox record is written. Passed 1 test / 10 assertions. This is test-only; runtime behavior did not change.
- Targeted Pint and `git diff --check` passed.
- These selected serial checks do not verify concurrent-writer/deadlock behavior or historical Tender snapshot reads. The accepted-pin gate, D-04/PL-06 dependencies, and Owner review also remain open. D-05 remains Review.
- An independent verifier reran the earlier focused set serially on MySQL: 9 tests / 220 assertions across the freeze/publication, Grade A/B, and IPC paths. That run preceded the added command-receipt assertion; the updated section regression passed separately at 1 test / 10 assertions, and the verifier confirmed the added zero-command-receipt assertion is correctly scoped.

## D-05 AC3 frozen-evidence mutation regression source — 2026-11-12

- Extended `DesignTransmittalTest::test_frozen_discipline_rejects_drawing_and_revision_mutations` with a pre-freeze revision reservation and exact scoped evidence metadata. After freeze, the test asserts evidence upload is rejected without a FileVersion, upload receipt, or private storage object; evidence attachment is rejected without changing the reservation, revision count, FileVersion count, audit, or outbox.
- This is regression source only. The focused PHPUnit/API test was deliberately not run at the Owner's direction; no database was opened or reset. D-05 remains Review.
- Targeted Pint passed for `apps/api/tests/Feature/Design/DesignTransmittalTest.php`; `git diff --check` passed. No test, static-analysis, build, or browser command was run.

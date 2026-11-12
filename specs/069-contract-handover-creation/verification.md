# Verification record

Status: implementation verified locally; owner review and BA-M11 completion remain open.

Scope: local dirty workcopy on `feature/dashboard-login-action-gates`; this checkpoint covers the newly added creation form and eligible-signer picker while preserving all unrelated existing changes.

## M-05 attachment-completeness source checkpoint — 2026-11-12

- Sign-off readiness now returns `HANDOVER_ATTACHMENT_REQUIRED` unless an attachment is linked to the exact current handover revision and its immutable FileVersion matches that handover ID/version, project, and Contract scope. The Site-activation write path repeats this prerequisite.
- Draft creation and the existing exact-version upload sequence remain available. EN/AR readiness copy comes from the server's `attachment_ready` projection. Signature method, LOA, completion-date, appointment, and other sign-off policy rules are unchanged.
- Regression sources cover missing attachment denial and no-side-effect history, a valid exact-version attachment reaching the existing signature-policy gate, wrong-Contract/wrong-version evidence rejection, and append-only attachment history.
- The Contracts OpenAPI handover response now declares `attachment_ready` as a required boolean, with `false` as the schema example. API and web projection regressions assert the no-attachment and attached states respectively; this aligns the existing typed parser with the API/OpenAPI contract without changing readiness or security behavior.
- **Allowed checks only:** `git diff --check` and PHP syntax checks. Tests, lint, typecheck, build, database, and browser checks remain deferred to the coordinated bulk pass. M-05 remains open.

Verification checkpoint — 2026-10-26:

- MySQL 8.0.33 isolated test database: clean `migrate:fresh --env=testing --force` completed all migrations in timestamp order. The `users` table was created before `projects`, and `projects` before `contracts`/handover tables; no foreign-key or users-table collision reproduced.
- API: `php artisan test tests/Feature/Contracts/ContractSiteHandoverTest.php` passed 6/6 tests and 112 assertions; sequential `php artisan test` passed 272/272 tests and 1,810 assertions.
- Candidate isolation: eligible signers are filtered by the exact owner/contractor company, project, contract, role, active grant status, active effective interval, `contract.handover.sign`, active account, and active company; wrong contract, expired, revoked, inactive, and wrong-company candidates were denied by focused coverage. The API response exposes only account ID and label.
- Create/BFF safety: focused web tests cover exact contract/business/record versions, stable idempotency command IDs, server-session use, same-origin and double-submit CSRF checks, and fail-closed result mapping. Web foundation tests passed 73/73; typecheck and production build passed.
- Static/contracts: Pint and PHPStan passed; targeted Biome passed on 12 handover files after fixing fixture-test import order and formatting; OpenAPI lint passed with four pre-existing Tender warnings and one pre-existing Contracts-phase example warning. The full contracts suite ran 365 tests with 362 passing; the three failures are unrelated to this slice (missing `record_version` in a Contracts-phase example and two PL-01 stale evidence-pin failures). Repository-wide Biome still reports unrelated formatting/import diagnostics in shared dirty-workcopy files; those were left unchanged.
- `git diff --check` passed. No push, merge, deploy, provider activation, production data/config change, or BA-M11 completion was performed.

Next dependency after this slice: accepted-LOA contract signing/activation requires validation of the Egyptian signature method; Site IR remains a separate module implementation.

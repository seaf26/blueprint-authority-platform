# Verification — protected Platform Tender setup administration

## Candidate

- Branch: `feature/protected-platform-tender-setup-admin`
- HEAD: `8f048fa1cb3b7c2c9f26715fcd52a4455fea7e46` (implementation is uncommitted)
- Base: the verified Identity candidate with the same SHA.
- Bootstrap: not executed. MySQL tests used synthetic actors and a disposable
  schema, which was dropped after verification.

## Checks

- Red test observed before implementation: the unauthenticated route returned
  404 because the route did not exist (expected authenticated API rejection).
- MySQL 8.0.33 focused feature suite passed (62 tests, 496 assertions):
  `DB_CONNECTION=mysql DB_HOST=127.0.0.1 DB_PORT=3306 DB_DATABASE=blueprint_authority_platform_tender_setup_admin_20261028 DB_USERNAME=root DB_PASSWORD='' php artisan test tests/Feature/IdentityAccess/PlatformTenderSetupAuthorityTest.php tests/Feature/IdentityAccess/TenderSetupBootstrapTest.php tests/Feature/Tender/TenderSetupAdministrationTest.php tests/Feature/Tender/TenderPackagePublicationTest.php tests/Feature/Tender/TenderPrequalificationSubmissionTest.php`.
  It
  covered issue/revoke, bootstrap-derived authority, ordinary company admin and
  unprotected Tender operator denials, expired/revoked authority, self-target
  denial, non-Platform target and scope-expansion denial, exact grant scope,
  audit/outbox/history writes, and direct grant/history/audit mutation denial.
- Scoped `./vendor/bin/pint --test <changed IdentityAccess and Tender test files>` passed.
- Scoped `./vendor/bin/phpstan analyse --memory-limit=1G <changed IdentityAccess files and focused tests>` passed with zero errors.
- `/opt/homebrew/opt/node@22/bin/node scripts/lint-openapi.mjs` passed for 9 public contract documents. It emitted the existing
  Foundation `/api/v1/health` missing-4XX warning.
- `/opt/homebrew/opt/node@22/bin/node --test scripts/lint-openapi.test.mjs` passed: 1 test.
- `/opt/homebrew/opt/node@22/bin/node scripts/validate-phase-integration.mjs` passed.
- `/opt/homebrew/opt/node@22/bin/node --test scripts/validate-phase-integration.test.mjs` passed: 11 tests.
- `git diff --check` passed after final edits.
- Full `validate-contracts.mjs` was also attempted and remains blocked by
  existing accepted-evidence pin mismatches in Identity, Tender, Contracts,
  Site, and Payments materials; those unrelated pins were not rewritten here.

## Review and limits

The issue/revoke HTTP operations are authenticated and re-evaluate the caller's
current stored authority and active Platform-company membership inside each
transaction. The accepted role and permission are fixed in code and in MySQL
guards; a request cannot supply a broader role, permission, company, project,
tender, or contract scope. Grant, append-only admin audit, grant history, and
outbox records are written within the same database transaction.

Self-issue and self-revoke are denied. No accepted rule defines a last-active
administrator safeguard, so this API does not add one; another current admin
can revoke an administrator's catalog-settings grant, including the last such
grant. The user/session authentication mechanism remains Passport `auth:api`
plus live database authority checks; no separate per-change step-up challenge
was specified. No rollback fault-injection test was added, so atomicity is
verified by transactional implementation and correlated successful writes,
not by simulating a mid-transaction storage failure.

No account, live grant, bootstrap, external service, or production data was
changed. No commit was created.

# PL-10 shared contract and CI integration gates

## Task checkpoint

- **Task:** PL-10 — shared contract and CI integration gates.
- **Owned scope:** `.github/workflows/ci.yml`; a narrowly-scoped workflow gate test/validator; and this PL-10 brief and verification record. Application and contract fixtures remain unchanged unless a current deterministic suite cannot run without a minimal repair.
- **Required contracts:** repository `AGENTS.md`; API PHP 8.3 tooling; web and contracts Node 22 lockfiles; `contracts/scripts/validate-contracts.mjs`; `contracts/scripts/lint-openapi.mjs`; and the fixed organization, signer, version, and clock fixtures already exercised by the focused suites.
- **Starting revision:** `eacc924a9a18b895b1e87480dfb3854ac8e0a690` on `feature/dashboard-login-action-gates`. The workcopy is extensively dirty with concurrent T-01, Identity, Design, API, web, and contract changes; those changes are not PL-10-owned and must remain intact.
- **Current CI baseline:** API uses ephemeral MySQL 8.4 and Redis 7.4; PHP is pinned to 8.3. Contracts and web use Node 22. The workflow already makes the focused runtime-boundary suites and nine-document OpenAPI lint explicit. This continuation expands the focused MySQL group to include opening/deadline consistency, bid revision cutoffs, and IPC quantity certification, and runs the fast boundary group before the full API suite.
- **Known blocking prerequisite:** T-01 changes `contracts/openapi/phases/tender.yaml`; the frozen PL-01 evidence hash therefore makes `node contracts/scripts/validate-contracts.mjs` fail. PL-10 must surface that check, not refresh `contracts/coverage/**`, mask it, or call CI/owner acceptance green.
- **Independent verification finding (2026-10-26):** the focused paths use synthetic fixed organisation/account IDs and exact version assertions, but several Design/Tender setup rows use runtime `now()` values without a frozen test clock. PL-10 may run those paths, but must not describe every focused fixture clock as fixed until the owning API work stabilises time explicitly.
- **Next dependency:** confirm the new focused test paths and ordering through the workflow source regression during the bulk pass, then run the hosted MySQL/Redis job and independent verification. The accepted PL-01 evidence-pin issue remains separate and must be surfaced rather than masked. This task remains open pending review and hosted evidence.

## CI execution

GitHub Actions runs only disposable runner services and does not call external providers. It uses the repository-supported PHP 8.3 and Node 22 runtimes.

```sh
# API: requires a disposable MySQL/Redis service configuration equivalent to CI.
composer install --working-dir=apps/api --no-interaction --prefer-dist --no-progress
composer run --working-dir=apps/api format:check
composer run --working-dir=apps/api analyse
(
  cd apps/api
  APP_ENV=testing DB_CONNECTION=mysql DB_HOST=127.0.0.1 DB_PORT=3306 \
    DB_DATABASE=blueprint_authority_test DB_USERNAME=root DB_PASSWORD='' \
    CACHE_STORE=redis QUEUE_CONNECTION=redis REDIS_HOST=127.0.0.1 REDIS_PORT=6379 \
    php artisan test --testsuite=Feature
  APP_ENV=testing DB_CONNECTION=mysql DB_HOST=127.0.0.1 DB_PORT=3306 \
    DB_DATABASE=blueprint_authority_test DB_USERNAME=root DB_PASSWORD='' \
    CACHE_STORE=redis QUEUE_CONNECTION=redis REDIS_HOST=127.0.0.1 REDIS_PORT=6379 \
    php artisan test tests/Feature/FoundationBootstrapTest.php \
    tests/Feature/Projects/ProjectReadRuntimeTest.php \
    tests/Feature/IdentityAccess/ScopedAccessTest.php \
    tests/Feature/ControlledEvidence/FileVersionMetadataRepositoryTest.php \
    tests/Feature/Design/DesignDrawingRegistrationTest.php \
    tests/Feature/Design/DesignTransmittalTest.php \
    tests/Feature/Tender/TenderPackagePublicationTest.php
)

# Contracts (Node 22).
npm ci --ignore-scripts --no-audit --prefix contracts
node --test contracts/scripts/validate-contracts.test.mjs contracts/scripts/validate-ci-gates.test.mjs
node contracts/scripts/validate-contracts.mjs
npm run lint:openapi --prefix contracts

# Web (Node 22).
npm ci --ignore-scripts --no-audit --prefix apps/web
npm run test:foundation --prefix apps/web
npm run lint --prefix apps/web
npm run typecheck --prefix apps/web
NEXT_TELEMETRY_DISABLED=1 npm run build --prefix apps/web
```

The focused API command is intentionally an integration-scope smoke suite, not a claim that SQLite proves MySQL locking or concurrency. CI's MySQL service is the relevant gate; transaction/deadlock behaviour remains subject to the focused tests' actual coverage and review.

## Runtime isolation

Do not use the Browser pane tools, resize any viewport, or navigate any shared browser tab. If you need runtime verification, use curl against your own dev server on a spare port and kill that server when done.

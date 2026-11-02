# Verification

## Scope

Branch: `feature/site-rfi-answer-inspection-link`, starting revision `89bdbb2`.
The command was exercised only through synthetic records in disposable MySQL
schemas; it was not invoked against a real account or non-test database.

## Red/green evidence

1. Before implementation, `php artisan test
   tests/Feature/IdentityAccess/TenderSetupBootstrapTest.php` failed because
   `identity-access:bootstrap-tender-setup` did not exist.
2. Before the immutable-audit trigger, its focused regression accepted an audit
   update and failed as intended. Before the rollback guard, calling the
   migration down path after a synthetic bootstrap tried to restore a non-null
   grantor and failed; the guard now rejects before any destructive DDL.
3. The expiry replay regression then failed as intended: after a first
   bootstrap at `t0` with `effective_until=t1`, an identical retry at
   `t2 > t1` exited 2 because the pre-replay validation rejected the expired
   timestamp.
4. After the replay ordering correction, the focused suite passed **10 tests /
   50 assertions**: exact authority tuple, audit/outbox, exact replay,
   post-expiry exact replay without a second effect, changed retry, existing
   authority, missing/ineligible target, ordinary null-grantor denial, consumed
   rollback denial, and append-only audit denial.

## Checks

| Command | Result |
| --- | --- |
| Isolated `php artisan migrate:fresh --force` | Passed; new schema/migration applies on MySQL. |
| Isolated bootstrap + Tender API tests | **21 tests / 180 assertions passed** after the replay correction. |
| Full isolated API suite | **447/448 passed**; the sole failure was the pre-existing Redis projection test because no Redis service was available. |
| Isolated Redis projection rerun | Temporary Redis `127.0.0.1:16379`, DBs 14/15 and a unique prefix: **1/1 test, 12 assertions passed**. This confirms the full-suite failure was environment-only. |
| Scoped Pint | Passed. |
| Scoped PHPStan | Passed with 0 errors. |
| Node 22 `node --test scripts/validate-tender.test.mjs` | **28/28 passed**. |
| Node 22 `npm run lint:openapi` | Passed for all 9 documents; existing Foundation health 4XX warning remains. |
| `git diff --check` | Passed. |

No web check was run: this slice adds no HTTP, BFF, or dashboard code. Full API
suite evidence is therefore limited to the stated environment-only Redis
availability failure; no second full run was performed.

The temporary Redis process was stopped with `shutdown nosave`, its two isolated
databases were flushed, and its empty temporary directory was removed. The
disposable MySQL schema `blueprint_authority_bootstrap_20261028` was dropped and
queried in `INFORMATION_SCHEMA`; it was absent after cleanup. The replay
correction used a separate disposable schema
`blueprint_authority_bootstrap_replay_20261028`, which is likewise removed and
verified absent after its focused checks.

## Replay re-verification — 2026-10-28

Starting from local commit `3721507a508016381e4e17c1f423e639fc884dee`, a fresh
recheck used only the disposable MySQL schema
`blueprint_authority_bootstrap_reverify_20261028`:

```sh
DB_CONNECTION=mysql DB_HOST=127.0.0.1 DB_PORT=3306 \
DB_DATABASE=blueprint_authority_bootstrap_reverify_20261028 \
DB_USERNAME=root DB_PASSWORD='' \
php artisan test tests/Feature/IdentityAccess/TenderSetupBootstrapTest.php \
  tests/Feature/Tender/TenderSetupAdministrationTest.php
```

It passed **21 tests / 180 assertions**, including the exact consumed retry
after expiry, changed-retry denial, and first-execution expired timestamp
denial. The following relevant static checks also passed:

```sh
./vendor/bin/pint --test app/Modules/IdentityAccess/Services/BootstrapTenderSetupAuthority.php \
  tests/Feature/IdentityAccess/TenderSetupBootstrapTest.php
./vendor/bin/phpstan analyse --memory-limit=1G \
  app/Modules/IdentityAccess/Services/BootstrapTenderSetupAuthority.php \
  app/Modules/IdentityAccess/Repositories/Contracts/CompanyRepository.php \
  app/Modules/IdentityAccess/Repositories/Contracts/CustomerAccountRepository.php \
  app/Modules/IdentityAccess/Repositories/Contracts/ScopedAccessGrantRepository.php \
  app/Modules/IdentityAccess/Repositories/Eloquent/EloquentCompanyRepository.php \
  app/Modules/IdentityAccess/Repositories/Eloquent/EloquentCustomerAccountRepository.php \
  app/Modules/IdentityAccess/Repositories/Eloquent/EloquentScopedAccessGrantRepository.php \
  tests/Feature/IdentityAccess/TenderSetupBootstrapTest.php
```

Pint passed and PHPStan reported **0 errors**. The disposable re-verification
schema is removed and confirmed absent after these checks.

## Remaining boundary

The later protected grant/revoke API and dashboard remain intentionally absent.
The existing first-administrator and protected-administration records are
synthetic contracts, not a production protocol for fresh authentication,
independent approval issuance, duty separation, current disclosure, or replay.
An eventual operator must supply an existing exact customer-account UUID, owner
approval reference, reason, and explicit future effective-until value; no real
account name, authority, or grant was supplied or created by this task.

## Superseding owner decision — 2026-10-28

The owner later approved the exact protected Platform issue/revoke API for the
existing Tender catalog/criteria grant. That later implementation and evidence
are tracked in `specs/100-protected-platform-tender-setup-admin/`. This does
not authorize execution of the one-time bootstrap or change its exact scope.

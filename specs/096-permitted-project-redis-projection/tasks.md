# Tasks — Scoped Redis projection for permitted projects

- [x] Inspect current Identity project-list flow, grant source and Redis-capable CI setup.
- [x] Record file ownership, source authority, cache safety boundary and checks.
- [x] Add a failing integration regression: repeated list read uses Redis; grant source is queried again; revocation immediately removes the project. (Confirmed red before implementation.)
- [x] Implement a scoped, versioned cache key and short-lived projection with MySQL fallback when Redis is unavailable.
- [x] Run focused DBngin MySQL+Redis tests, Identity checks, PHPStan/Pint and relevant contract checks.
- [x] Record exact evidence and remaining PL-14 scope; keep owner acceptance open.
- [ ] Owner end review and acceptance. No story is marked done.

## 2026-10-28 current-branch verification checkpoint

- Ran the complete API suite once, sequentially, on disposable DBngin MySQL schema `blueprint_authority_verify_20261028b` after confirming it was absent; MySQL was `8.0.33` at `127.0.0.1:3306`.
- `php artisan test --no-coverage` under the explicit MySQL environment returned exit `2`: **439/440** tests and **3,687** assertions passed. The sole existing Redis projection test failed with `Connection refused`; no retry or concurrent test run was started.
- The exact disposable schema was dropped and verified absent. No story/gate is accepted or marked Done.

## 2026-10-28 isolated Redis re-verification

- Confirmed the named Redis cache store uses `REDIS_HOST` / `REDIS_PORT` / `REDIS_CACHE_DB`; started an isolated Redis `8.6.3` server on free port `16381` with persistence disabled and private indexes 14/15.
- The previously failing projection regression passed **1/1, 12 assertions** on `blueprint_authority_redis_focus_20261028b`. A fresh, preflight-absent `blueprint_authority_verify_redis_20261028b` then ran the complete suite once, sequentially: **440/440** tests, **3,699** assertions, exit `0`, `720561ms`.
- Both exact MySQL schemas were dropped and verified absent. The temporary Redis server was stopped with `shutdown nosave`, its port was confirmed free, and its temporary directory was removed. No story/gate is accepted or marked Done.

# Tender opening attendance foundation — verification

## Verified partial implementation — 2026-10-26

- MySQL append-only per-Tender configuration, member roster, and attendance records are implemented with immutable-record triggers.
- Procurement configuration checks exact Tender authority and re-validates current Owner-company committee grants. Chair authority is checked separately.
- Authenticated self check-in is restricted to currently appointed members, the scheduled time, and idempotent command retries.
- The read-only readiness API and dashboard show the roster, quorum/time blockers, and the outstanding protection blocker. They do not return or render sealed file bytes or prices.
- OpenAPI paths are present in both the Tender document and aggregate API index.

### Evidence

- `cd apps/api && php artisan test --filter=TenderOpeningConfigurationTest` — 6 tests, 51 assertions passed.
- `cd apps/api && vendor/bin/phpstan analyse app/Modules/Tender --memory-limit=1G --no-progress` — passed, 0 errors.
- `cd apps/web && node --test scripts/dashboard-data.test.mjs` — 54 tests passed.
- `cd apps/web && npm run typecheck` — passed.
- `cd apps/web && npm run build` — passed; Tender opening route generated as a dynamic page.
- `cd contracts && node --test scripts/validate-tender.test.mjs` — 26 tests passed.
- `cd contracts && node --test scripts/validate-phase-integration.test.mjs` — 8 tests passed.
- `cd contracts && npm run lint:openapi` — passed with five existing warnings unrelated to these opening endpoints.
- The project-document register check run before this slice passed: 20 tests, 163 assertions.

## Procurement setup UI extension — 2026-10-26

- The Procurement view now lists only active accounts whose current grants match this exact Tender and project. Each result is rechecked by the full Identity Access policy; inactive accounts, stale grants, and grants for another Tender are excluded. Non-Procurement viewers receive an empty candidate list.
- Procurement can choose a chair, committee members, minimum attendance and a new scheduled time from the dashboard. The command uses the session BFF, CSRF/trusted-origin checks and idempotency key; the API revalidates every grant before saving.
- The Tender publication confirmation links directly to the new opening workspace.

Additional evidence: `TenderOpeningConfigurationTest` — 9 tests / 72 assertions; Identity Access + Tender PHPStan — 0 errors; dashboard data tests — 57 passed; web typecheck/build passed; Tender + phase integration contract tests passed; OpenAPI lint passed for all 9 public contract documents (5 pre-existing Tender/health warnings).

- Added a durable `/dashboard/tenders/openings` navigation page backed by `GET /api/v1/tenders/my-openings`. The API returns only published Tenders where the current Owner account has a current exact-Tender procurement or committee role; the server BFF projects only package number, opening time and the current role. The page links back into each readiness workspace.

This is separate from the still-blocked official envelope opening and signed minutes noted below.

### Still open

- This does not complete T-05 or BA-T11/BA-T12. Official bid-envelope decryption/reveal is disabled pending an approved at-rest encryption and key-management approach. Official minutes and attendee signatures are disabled pending validation of the accepted signature method. Production validation of DEC-03 also remains open.
- The full contract coverage suite still reports the existing EV-TENDER / BA-T09 and EV-CONTRACTS / BA-M12 stale artifact/API-operation pins. These accepted evidence pins were not rewritten.
- No database was seeded or external provider/payment action was performed as part of this slice.

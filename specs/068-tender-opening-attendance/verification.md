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

The Tender openings queue metadata now uses the same localized EN/AR dictionary title and description as its visible page. Deferred source regression covers both values; no checks were run.

## Chair attendance remains independent of opening authority — 2026-11-12

The committee chair is now selected, listed, and checked in using only its exact Tender-scoped `tender.opening.attend` permission. A separate `tender.bid.open` permission is no longer required for the readiness workspace, committee configuration, or check-in, and the guarded local preview no longer seeds it for the chair. Existing deterministic preview chair grants are narrowed only when their sole permission drift is this known gated right, with grant and record versions incremented; other drift still fails closed. The Owner evaluation-approver permission is unchanged. Regression sources use an attendance-only chair and assert the gated opening right is absent from the chair grant. No tests, database seeding, lint, typecheck, or build were run; official opening and signed minutes remain disabled.

An independent review found that a candidate with both committee roles was projected only as a member, preventing chair selection, and that the workspace could report a configured dual-role chair as a member. Eligible candidates now expose chair eligibility when they hold the chair attendance role; a configured viewer's displayed role comes from the exact current roster record. Regression sources cover both candidate and configured-viewer outcomes. No checks were run.

## Effective extended bid-deadline guard — implementation added, verification deferred

Opening configuration now reads the latest immutable bid-deadline version while holding the Tender package lock, matching the lock order used by deadline extension and the effective cutoff used by bid submission/status projections. A scheduled opening before that latest cutoff is rejected; a schedule after it remains eligible. If a later extension passes an already configured opening, the readiness projection adds `opening-before-current-bid-deadline` so the committee sees that it must be rescheduled. Added API regression cases for these boundaries plus a BFF parser and EN/AR copy regression source. The regression sources have not been run; T-05 remains open pending the coordinated verification and review.

This is separate from the still-blocked official envelope opening and signed minutes noted below.

## Private response and project locale follow-up — 2026-11-10

- The readiness workspace and Owner opening queue contain scoped committee member labels, roles, attendance, and scheduled opening information. Route middleware now sets `Cache-Control: private, no-store` on all responses for the opening workspace, Owner opening queue, configuration, and self check-in, including framework-generated authentication and validation failures.
- The opening-workspace document title now resolves the Tender's project locale, matching the page body when it differs from the account locale. Unauthenticated or unavailable project context falls back to the existing dashboard locale.
- Added deferred API assertions in `TenderOpeningConfigurationTest` for successful private responses and request-validation errors, plus a web source regression in `apps/web/scripts/tender-opening-private-workspace.test.mjs`. No checks or browser walkthrough were run; T-05 remains open for the coordinated bulk verification and full role/state acceptance.

### Still open

- This does not complete T-05 or BA-T11/BA-T12. Official bid-envelope decryption/reveal is disabled pending an approved at-rest encryption and key-management approach. Official minutes and attendee signatures are disabled pending validation of the accepted signature method. Production validation of DEC-03 also remains open.
- The full contract coverage suite still reports the existing EV-TENDER / BA-T09 and EV-CONTRACTS / BA-M12 stale artifact/API-operation pins. These accepted evidence pins were not rewritten.
- No database was seeded or external provider/payment action was performed as part of this slice.

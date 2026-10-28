# Verification — PL-13 company entitlement resolver

## Scope

This is the resolver subtask only. It reads one company's accepted current plan and latest verified period, and returns `active`, `grace`, `not-started`, `expired`, or `unentitled`. It does not issue Identity grants or alter any workflow route. PL-13, BA-SUB03/04, G0C and owner review remain open.

## Evidence

- TDD RED: the focused MySQL test first failed because the resolver service did not exist.
- Focused entitlement tests on DBngin MySQL 8.0.33: **8 tests / 18 assertions passed**.
- Subscription and CompanySubscriptions feature suites, run sequentially on the same disposable MySQL database: **26 tests / 84 assertions passed**.
- PHPStan on `app/Modules/CompanySubscriptions` and the new feature test: **0 errors**.
- Pint on all changed PHP files: passed.
- `git diff --check`: passed.
- The tests cover current active period, inclusive period start, exact period end entering Grace, the last instant of seven-day Grace, the exclusive Grace end, pending subscription/period denial, missing subscription, and company isolation.
- Database `blueprint_authority_entitlement_20261028` and temporary Passport test keys were local test-only resources; they were removed after verification. No provider, payment, deployment, or production data was used.

## Limits and next dependency

- No Contract/Site command is guarded yet; this resolver alone does not enforce the product rule.
- Next, wire entitlement checks after ordinary scoped authorization and separation-of-duties checks, covering operational Contract/Site mutations while preserving reads/exports, invited Tender work, and accepted LOA history. Add the reviewed error/recovery contract at that boundary.
- No story or gate is marked Done; no owner acceptance is implied.

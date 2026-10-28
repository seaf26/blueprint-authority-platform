# PL-13 Task 2 — Contract/Site mutation entitlement verification

- **Status:** implementation verified locally; owner review and PL-01 evidence refresh remain open.
- **Branch:** `feature/company-entitlement-resolver`.
- **Starting revision:** `f3a8b8b71bde82c67c6e8bb812e93327e131b570`.
- **Behavior:** current active company account must have an accepted, verified period that resolves to Active or Grace before Site and Contract site-handover writes. Pending, not-started, expired, missing subscription, or missing active company account cannot mutate. Denied subscription calls return HTTP 403 `COMPANY_SUBSCRIPTION_REQUIRED` and `/dashboard/billing`. Existing scoped authorization still runs for entitled requests.
- **Preserved paths:** Site reads/downloads, all Tender routes (including bidder registration, qualification and bid submission), Design sign-off, accepted LOA records, and payment routes are outside this gate. The route inventory test checks every currently registered mutating `site.*` route and Contract site-handover write. Persisted handover tests confirm the accepted LOA reference is unchanged after Site activation.
- **MySQL evidence:** temporary schema `blueprint_authority_entitlement_route_20261028` on local MySQL 8.0.33; dropped after tests. Temporary Passport test keys were removed. No container or payment provider was started.

## Checks

- `php artisan test --filter='CompanyOperationalEntitlementMiddlewareTest|CompanyMutationEntitlementTest'` — **passed**, 14 tests / 106 assertions.
- `php artisan test tests/Feature/Site` — **passed**, 34 tests / 286 assertions.
- `php artisan test --filter=ContractSiteHandoverTest` — **passed**, 7 tests / 121 assertions.
- `php artisan test --filter='TenderRegistrationTest|TenderPrequalificationSubmissionTest|TenderIssuedDocumentsReadTest|ContractSiteHandoverTest'` — **passed**, 50 tests / 481 assertions. Tender bidder fixtures do not seed a company subscription; registration, qualification, sealed-bid submission, and LOA preservation passed.
- `php artisan test tests/Feature/CompanySubscriptions tests/Feature/Subscriptions` — **passed**, 32 tests / 172 assertions.
- `composer format:check` — **passed** (Pint).
- `composer analyse` — **passed**, 0 PHPStan errors.
- `npm run lint:openapi` — **passed**, all 9 public contract documents validated. Existing health-route warning and Node 20 deprecation notices remain.
- `npm test` — **not clean**: 424 passed, 2 failed in `validate-pl-01-coverage.test.mjs`. The failures report stale, independently reviewed evidence pins across EV-IDENTITY, EV-TENDER, EV-CONTRACTS, EV-SITE and EV-PAYMENTS. EV-SITE also flags the necessary Site fixture test change and this Site schema's added billing error. The validator intentionally does not permit these reviewed pins to be silently rewritten. PL-01 coverage refresh is therefore still required before the full contracts gate can pass.
- `git diff --check` — **passed**.

## Scope boundary and next dependency

This slice does not decide plan pricing/limits, payment provider setup, nor wider Contract mutation entitlement beyond site handover. Continue with the reviewed PL-01 coverage/evidence reconciliation before treating the repository-wide contract gate as passing. Do not mark the task Done until Seaf reviews this exact result.

# Verification — Company subscription foundation

## Implemented

- Migration `2026_10_26_162000_create_company_subscription_foundation_tables.php` creates `platform_plans`, append-only `platform_plan_versions`, `company_subscriptions`, append-only `company_subscription_periods`, and append-only `platform_subscription_ledger_entries`.
- Platform payment rows reference a company, subscription, and optional period. The table is separate from any Contractor IPC or Consultant penalty ledger.
- Added Eloquent models and relationships under `app/Modules/CompanySubscriptions/Models`.
- Added company-scoped `COMPANY_BILLING_ADMINISTRATOR` access and `GET /api/v1/billing/subscription`. The response selects the exact accepted plan version and its current period and omits company and storage metadata.
- Added the authenticated server-side Next.js read and the `/dashboard/billing` page. It displays accepted terms and period state, or the API's concealed unavailable state. The page does not initiate checkout or payment.
- No plan data, price, limit, entitlement, provider, or payment is seeded or activated.

## Checks

- Focused test-first MySQL run: first failed because the tables did not exist; second exposed MySQL's 64-character foreign-key identifier limit; after explicit short constraint names, 3 tests / 10 assertions passed.
- Fresh full API suite after applying the migration: 227 tests / 1,395 assertions passed on MySQL.
- `composer run format:check`: passed; `composer run analyse`: passed, 0 errors.
- Repository `git diff --check`: passed; API health returned 200.
- Billing read focused MySQL tests: 5 tests / 15 assertions passed.
- Fresh full API suite after the Billing Admin read slice: 232 tests / 1,410 assertions passed on MySQL; Pint passed; PHPStan passed with 0 errors.
- Web dashboard foundation tests: 43 passed; `npm run typecheck` passed; production build passed and includes `/dashboard/billing`; focused Biome lint and `git diff --check` passed.
- Contract regression suite: 362 of 365 passed; three Tender accepted-evidence-pin regressions remain. They were not changed as part of this subscription slice.
- Local MySQL migration `2026_10_26_163000_add_company_billing_capability_and_plan_acceptance.php` applied successfully.

## Limits

This remains partial PL-11 work. Verified callback processing and Active/Grace entitlement enforcement exist, but the system has no user-facing checkout creator, renewal workflow, or real payment flow. Operational grace is unset by default and can be configured with `COMPANY_SUBSCRIPTION_GRACE_DAYS`. Plan prices/limits and Paymob onboarding remain validation items. The authenticated end-to-end browser flow still requires verification with a current Billing Admin account and subscription record.

## Coding checkpoint — configurable operational grace — 2026-11-11

- Removed the hard-coded seven-day operational mutation grace period. `COMPANY_SUBSCRIPTION_GRACE_DAYS` is optional; when unset, blank, zero, negative, or invalid, mutation entitlement ends at the exact verified period end. A positive integer enables that many calendar days.
- Updated synthetic regression sources to make seven-day cases explicitly configure seven days and to cover unset and malformed configuration failing closed. The middleware grace-path source also sets its test policy explicitly.
- No tests or checks were run in this coding batch. Include both subscription entitlement feature tests in the coordinated API/MySQL bulk pass. PL-11–PL-13 remain open pending verification and review; no live checkout or provider setting was enabled.

## PL-12 callback checkpoint — blocked before production change

### Task brief

- Task: PL-12 subscription-provider adapter slice.
- Revision inspected: `eacc924` on `feature/dashboard-login-action-gates`.
- Intended ownership: `apps/api/app/Modules/CompanySubscriptions/`, its focused feature tests, and subscription contract/spec evidence only.
- Required inputs: an accepted PL-12 checkout/callback correlation and subscription-period transition contract; the existing PL-11 foundation; and Paymob's current Transaction Processed Callback and HMAC documentation.
- Intended checks: focused disposable-MySQL tests, Pint, PHPStan, and the relevant contract validation.
- Next dependency: owner-approved PL-12 contract mapping.

### Precise blocker

No accepted PL-12 contract is present in this repository at the inspected revision. The only owning task explicitly leaves pending checkout and immutable provider callback records "after PL-12 contract mapping". The PL-11 brief also explicitly excludes checkout, Paymob callbacks, and renewal.

The foundation stores an already-selected plan version and a period's fixed `starts_at`/`ends_at`, but defines neither the lifecycle that creates/selects the one pending period for a checkout request nor the allowed subscription/period state transitions for a verified, duplicate, failed, refunded, late, or out-of-order provider event. In particular, the still-pending owner decision on interval policy makes a renewal end date unknowable without inventing commercial policy.

Paymob's official documentation supplies the technical callback trust boundary (a server-to-server POST Transaction Processed Callback, fixed-order HMAC-SHA-512 verification, and redirects only for presentation) but does not define Blueprint Authority's company/subscription/period correlation or its business transition policy. Therefore no provider adapter, callback endpoint, schema/migration, or activation/renewal code was added. The existing unchecked PL-12-mapping task remains unchecked.

Required owner contract decisions before implementation:

1. Immutable checkout-request fields and the exact provider order/reference used to bind one company, subscription, plan version, and one preselected pending period.
2. The allowed transition matrix and terminal/out-of-order handling for provider transaction IDs (including duplicate, late success after failure, refund, void, capture, and partial-payment outcomes).
3. The exact period creation and renewal boundary rule, including the timezone/calendar semantics for `interval_count` and `interval_unit`.
4. The approved secret-storage/configuration boundary and callback endpoint exposure policy; production must fail closed until its provider HMAC secret is configured by the owner.

### Checkpoint results

- `composer run test -- tests/Feature/CompanySubscriptions/ReadCompanySubscriptionTest.php tests/Feature/Subscriptions/CompanySubscriptionFoundationTest.php`: passed — 8 tests, 25 assertions, on the configured disposable MySQL test database.
- `composer run analyse`: passed — PHPStan 0 errors.
- `composer run format:check`: failed on the pre-existing out-of-scope `routes/api.php` `ordered_imports` violation; it was not modified.
- `npm run validate` in `contracts/`: failed on 15 pre-existing PL-01 evidence-pin/API-operation mismatches for Tender, Contracts, and Site; no subscription contract file was changed.
- `git diff --check`: passed.

## PL-12 callback implementation checkpoint — 2026-10-27

### Implemented

- Added append-only `company_subscription_checkout_requests`, bound to one company, subscription, exact plan-version ID, amount, currency, unique company idempotency key, and unique Paymob order reference.
- Added append-only Paymob callback records with provider transaction/order references, verified event kind, amount/currency, outcome flags, receipt time, and a SHA-256 digest. Exact callback retries deduplicate; later status events on the same transaction remain auditable. No raw callback body, HMAC, or card PAN is persisted.
- Added `POST /api/v1/billing/subscription/paymob/callback`. It verifies the documented Paymob transaction HMAC-SHA-512 order from the server-only `PAYMOB_HMAC_SECRET`; absent or invalid signatures do not persist a callback or change subscription state.
- Kept callback state-transition rules in `ProcessPaymobSubscriptionCallback` and moved database transaction, locking, callback/period/ledger writes, and subscription updates behind `CompanySubscriptionProviderCallbackRepository` with an Eloquent implementation.
- A callback activates access only when its Paymob order reference, exact amount and currency, company subscription, and accepted/current plan version all match, and the event is successful and not pending, refunded, or voided. Activation, period creation, and the separate platform-subscription ledger entry share one MySQL transaction. Exact callback-payload uniqueness and checkout-period uniqueness prevent duplicate activation.
- The first verified period starts at callback acceptance time in UTC. Later verified periods begin at the prior verified period end and use the exact plan version's interval. Existing pending placeholder periods do not shift the renewal boundary.
- The browser redirect is not used to activate access. No checkout creator, Paymob API call, provider secret, plan price, or live payment has been configured.

### Owner-approved behavior applied

- Pending checkout is server-bound to company and exact plan version.
- Only verified Paymob success can create a period; duplicates cannot create a second period.
- Redirects, mismatched callbacks, failures, refunds, and voids do not activate access.
- Billing periods use the accepted version interval, are stored in UTC, and renew from the preceding verified period end.

### Verification evidence

- Focused MySQL suite: `CompanySubscriptionCallbackTest`, `CompanySubscriptionFoundationTest`, and `ReadCompanySubscriptionTest` passed — 18 tests, 66 assertions.
- Full API MySQL suite: `cd apps/api && php artisan test --compact` passed — 384 tests, 2,948 assertions (2026-10-27).
- PHPStan on `app/Modules/CompanySubscriptions`: passed, 0 errors.
- Pint on the touched module, migration, and callback tests: passed.
- OpenAPI lint: all nine documents valid; the sole warning is the existing health-route missing-4xx warning.
- `git diff --check`: passed.
- Full contracts `npm test` completed under Node 22.23.2: 403 tests, 400 passed, 3 failed. The phase-integration test file passed separately (9 tests). The remaining validator errors are 15 accepted PL-01 evidence/API coverage mismatches across Tender, Contracts, and Site; their pins remain unchanged.

### Still open

- No checkout-intention API or customer checkout flow exists; that requires validated plan pricing and configured Paymob account credentials/merchant IDs.
- `PAYMOB_HMAC_SECRET` remains blank in `.env.example` and is not configured in local runtime.
- Pricing, entitlements/limits, provider onboarding, refund/void accounting and post-activation access response, and broader renewal/expiry entitlement enforcement remain outside this slice. Later refund/void callbacks are logged but do not automatically reverse an earlier activation.
- No production or live-provider callback has been exercised. Synthetic MySQL callbacks prove the local transition and idempotency behavior only.

## PL-13 operational entitlement route and recovery checkpoint — 2026-11-09

- IPC claim submission, QS/RE certifications, Owner instruction, scoped quantity evidence uploads, and Contractor/RE/Owner quantity-dispute commands now use the existing fail-closed `RequireCompanyMutationEntitlement` middleware. Current scoped read queues, options, and histories remain available without mutation entitlement; Tender bidder writes remain outside the company operational gate.
- The route-inventory regression now covers all state-changing `contracts.*`, `payments.*`, and `site.*` routes plus Contract handovers, and retains negative assertions for read routes and free Tender workflows. A request-level regression source asserts an unpaid IPC command is rejected with the billing recovery path before command validation.
- The Contractor, QS, RE, and Owner Payment mutation adapters preserve the middleware's `COMPANY_SUBSCRIPTION_REQUIRED` response separately from ordinary concealed scope denial. All corresponding mutation panels now show the shared English/Arabic billing recovery link; authorization failures retain their existing inaccessible/denied presentation.
- Regression sources were added or extended in `apps/api/tests/Feature/Subscriptions/CompanyOperationalEntitlementMiddlewareTest.php`, `apps/web/scripts/dashboard-data.test.mjs`, `apps/web/scripts/payment-dashboard-localization.test.mjs`, and `apps/web/scripts/payment-entitlement-recovery.test.mjs`. **No checks were run** in this coding batch; run them with the final subscription/payment verification. PL-13 and dependent payment tasks remain open pending the full acceptance matrix, local subscription records/terms, bulk verification, and owner review.

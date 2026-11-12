# Company Billing dashboard localization

## Purpose

Localize the existing read-only Company Billing page for English and Arabic. This is a presentation-only task that closes a dashboard language gap without introducing billing behavior or changing subscription policy.

## Current state and evidence sources

- `apps/web/src/app/(main)/dashboard/billing/page.tsx` reads the `ba_session` server cookie and calls `companySubscription(handle)`. It currently renders English-only copy and `en-GB` dates, with no page-level `lang` or `dir`.
- `apps/web/src/server/auth/bff.ts` calls the authenticated `GET /api/v1/billing/subscription` route with the server-held bearer token, `cache: "no-store"`, and redirects on unauthenticated status at the page.
- `apps/web/src/server/auth/dashboard-data.mjs` validates the subscription response and exposes only the current subscription, accepted plan, and current period. Raw amount is `amount_minor`; currency is a three-letter code; interval count and unit are preserved; entitlements remain dynamic values.
- Synthetic response source: `apps/web/scripts/dashboard-data.test.mjs`, test `loads only the current company's accepted plan and current period through the server session` (near line 2700). It currently has plan code `business`, version 2, `125000` minor units, `EGP`, one `month`, one entitlement, and a pending period. The API-side authorization and read shape are covered by `apps/api/tests/Feature/CompanySubscriptions/ReadCompanySubscriptionTest.php`; its fixtures are test-generated and not persistent local preview data.
- `specs/062-company-subscription-foundation/tasks.md` confirms the dashboard read is implemented, no plan values are seeded, and checkout/provider activation remain pending product/provider decisions.

## Scope

1. Resolve locale from the existing `ba_locale` cookie using `resolveDashboardLocale`; support the existing `en` and `ar` locales.
2. Localize page metadata, heading, description, accepted plan details, interval labels, period details, no-period state, denied/inaccessible/unavailable states, and the read-only/checkout-disabled note.
3. Render the page content with the selected locale and correct `lang` and `dir` (`en`/`ltr`, `ar`/`rtl`). Use logical layout utilities and isolate raw values such as plan codes, version identifiers, currency codes, status enum fallbacks, entitlement keys/values, and numeric quantities with `<bdi dir="auto">` where needed.
4. Format date labels with `en-GB` or `ar-EG`, keeping UTC as the time zone. Translate only known API enum values (subscription and period states, interval units); preserve unknown values in a bidi-isolated fallback.
5. Add a focused source regression file for localization coverage and keep it unrun until the project's agreed bulk verification stage.

## Out of scope and invariants

- No API, BFF, database, subscription, entitlement, checkout, provider, or payment changes.
- Do not calculate major-unit prices from `amountMinor`, infer price semantics, change API values, or fabricate plan/entitlement data.
- Do not add a checkout button or enable payment processing.
- Preserve unauthenticated redirect and the existing denied, inaccessible, and unavailable distinctions.
- No real company or billing data. Browser walkthrough data must be synthetic.

## Acceptance criteria

- English and Arabic page content is fully localized for every currently rendered branch, including metadata and status fallbacks.
- The Arabic page content exposes `lang="ar"` and `dir="rtl"`; the English page exposes `lang="en"` and `dir="ltr"`.
- Dates use the selected locale while staying in UTC.
- Amount-minor, currency, interval, entitlement, plan, version, and enum values remain exactly sourced from the API and readable in both directions.
- Missing current period remains a localized empty state; authorization denial and unavailable API remain distinct localized states.
- No billing API or workflow contract changes occur.
- Regression source is added but not executed in this coding phase. Lint, typecheck, build, API/web tests, and browser walkthrough are deferred to the bulk verification batch.

## Data, accounts, and credentials for later review

- Automated regression data: the synthetic fixture in `apps/web/scripts/dashboard-data.test.mjs` noted above; no credentials are required for that isolated adapter test.
- API authorization data: test-generated users, companies, and Billing Admin grants in `apps/api/tests/Feature/CompanySubscriptions/ReadCompanySubscriptionTest.php`; the test uses framework authentication, not a reusable login.
- Authenticated browser review requires a local account with the Billing Admin capability for a company that has a synthetic subscription response. The repository does not seed plan values, and the available role preview identities have not been verified to include this grant. Use existing ignored local configuration for the Owner preview email/password only if a matching synthetic Billing Admin account already exists; never print or copy the password into this spec, source, logs, or chat. Otherwise record the browser check as blocked on a safe local Billing Admin fixture/account and do not grant a new permission as part of this UI-only task.

## Files expected to change

- `apps/web/src/app/(main)/dashboard/billing/page.tsx`
- `apps/web/src/lib/i18n/dashboard-locale.ts`
- `apps/web/scripts/company-billing-localization.test.mjs` (new, deferred execution)
- `specs/140-company-billing-localization/tasks.md`
- `specs/009-payments-closeout-contracts/verification.md` (implementation checkpoint only; no claim of verification)

## Decisions still deferred

Product validation of plan pricing and entitlement limits; payment provider setup and approval; whether/when to expose checkout. These do not block localizing the existing read-only projection.

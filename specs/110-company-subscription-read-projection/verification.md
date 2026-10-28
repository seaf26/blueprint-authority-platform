# PL-14 slice verification

- **Date:** 2026-10-28
- **Branch:** `feature/pl-14-company-subscription-projection`
- **Implementation commit:** `5a934ac2cbf50a62802df2036d64fb7881b13ad7`, pushed to GitHub. Base `a00d098aad5c5ffef992f99b71a29e4615972f8d`.
- **Test-first evidence:** the new callback/read test first failed at the expected cache-hit assertion because the second request queried `company_subscriptions` again. After implementation, the same test passed.
- **Focused MySQL verification:** `php artisan test tests/Feature/Subscriptions/CompanySubscriptionCallbackTest.php tests/Feature/CompanySubscriptions/CompanySubscriptionReadProjectionCacheTest.php tests/Feature/CompanySubscriptions/ReadCompanySubscriptionTest.php` — **21 tests / 82 assertions passed**. The configured connection reported `mysql/mysql`.
- **Static checks:** `composer run format:check` passed; `composer run analyse` passed with 0 errors; `git diff --check` passed.
- **Redis behavior:** focused tests use Laravel's tagged array cache store to verify company-scoped isolation, capability/account-version key separation, cache hit, and successful-callback invalidation. The billing read test also points Redis at an unavailable local port and confirms MySQL still answers. No user data or provider credentials used.
- **Full API suite:** running alone against the disposable MySQL test database; active process session `6176`, result pending.
- **GitHub Actions:** run [40709548283](https://github.com/seaf26/blueprint-authority-platform/actions/runs/40709548283) is running API, web and contract jobs; no conclusion yet.
- **Contracts suite:** `npm test` completed **424/426**. The only failures are the two PL-01 coverage snapshot tests, each reporting 22 pre-existing evidence-pin/assertion/API-operation mismatches across EV-IDENTITY, EV-TENDER, EV-CONTRACTS, EV-SITE, and EV-PAYMENTS. Accepted pins were not edited. No OpenAPI/API shape changed.
- **Known test environment incident:** one earlier attempt ran the focused MySQL suite concurrently with the full API suite, both against `blueprint_authority_platform_test`, and MySQL deadlocked while dropping tables. The full run was stopped; the focused suite passed on a clean sequential rerun. No implementation finding resulted.
- **Scope left open:** this adds only a cached company Billing Admin read projection. PL-14 still needs contract/project workflow queue projections and invalidation for scoped access and other subscription/workflow changes. It does not cache mutation authorization. No deployment or real Paymob call.

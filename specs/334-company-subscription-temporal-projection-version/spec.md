# PL-14 company subscription projection period-boundary freshness

## Brief

- **Task:** Close the Billing read-projection gap where its cached `current_period` survives a verified period's start or expiry boundary without a database write.
- **Base:** `dev` at `d7f79abe572a6c6e984ffd5f53cbca4b7ce1b5e3` (`github/dev`). Preserve the pre-existing untracked `tmp/` tree.
- **Acceptance source:** PL-14 (`Notion task 40036430-8dec-8148-b4d0-c3316c5e00a2`), especially the requirement that subscription entitlement changes invalidate affected projections while authoritative access remains current.

## Exact dependency chain

1. `ReadCompanySubscription::execute()` reads `CompanySubscriptionReadRepository::currentAcceptedProjectionVersionForCompany()` before using the cache.
2. `EloquentCompanySubscriptionReadRepository` derives that version from the accepted subscription and the period that is current at the request's server time (`starts_at <= now < ends_at`, with the same accepted subscription and plan version, and the same `pending`/`verified` states used by the projection query).
3. `CompanySubscriptionReadProjectionCache` includes that source version in its account/company/authority-scoped key. A boundary transition therefore makes the prior projection unreachable even if the subscription row version did not change.
4. `CompanyMutationEntitlement::forCompany()` remains outside the cached projection and continues to read current entitlement from MySQL for each request.
5. `ReadCompanySubscriptionTest::test_projection_version_tracks_a_period_start_without_a_subscription_row_write()` and `test_mutation_access_is_current_and_is_not_part_of_the_cached_subscription_projection()` cover the period start and expiry boundaries, plus distinct active, grace, and expired mutation-access states.

These dependencies stay within Company Subscriptions. No module writes another module's tables. Redis remains an optional, disposable read optimization; authorization and mutation entitlement remain MySQL-backed.

## Acceptance

1. A cached billing projection uses a source version that changes when the current period becomes current or ceases to be current, including a time boundary that has no accompanying row mutation.
2. The endpoint no longer returns an expired `current_period` from the previous cache key after the period end; the accepted plan remains available.
3. Mutation entitlement is still independently recalculated from current MySQL state and retains the existing configured grace behavior.
4. Account/company scope, grant/capability fingerprinting, callback invalidation, fallback behavior, response schema, and financial policy remain unchanged.
5. Regression source asserts the source version changes across period start and expiry boundaries and checks the endpoint's current-period and entitlement projections.

## Coding checkpoint — 2026-11-15

Implemented the time-effective current-period ID in the subscription read-projection source version and added deferred API regression assertions for period start, active period, expiry, and the existing active/grace/expired entitlement states. No test, lint, typecheck, build, browser, API/DB check, migration, or Notion status update was run. `git diff --check` is the only permitted check before fresh independent review. PL-14 remains open pending its broader projections/invalidation acceptance, dependencies, coordinated bulk verification, and Owner review.

## Fresh source review

A fresh read-only reviewer reported no findings. The review confirmed the source-version query matches the accepted subscription and plan, the projection's current-period state/window rules, independent uncached MySQL entitlement calculation, and the deferred start/expiry regression coverage. The reviewer ran no checks. This review does not close PL-14 or replace the coordinated bulk verification.

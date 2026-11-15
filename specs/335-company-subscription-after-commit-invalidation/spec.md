# PL-14 company subscription callback invalidation after commit

## Brief

- **Task:** Defer Billing projection invalidation caused by successful subscription activation until the enclosing database transaction commits.
- **Base:** `dev` at `96a1a98` (`github/dev`). Preserve the pre-existing untracked `tmp/` tree.
- **Acceptance source:** PL-14 (`Notion task 40036430-8dec-8148-b4d0-c3316c5e00a2`), which requires subscription changes to invalidate affected projections and retains MySQL as the authority.
- **Gap evidence:** `ProcessPaymobSubscriptionCallback::execute()` invalidated the company cache after its repository transaction returned. If that repository transaction is nested in an outer transaction, this clears the projection before the activation is committed.

## Exact dependency chain

1. `ProcessPaymobSubscriptionCallback::execute()` validates and correlates the callback, then asks `CompanySubscriptionProviderCallbackRepository::transaction()` to atomically append callback, period, ledger, and activation changes.
2. Only a successful `activated` result with the exact company ID schedules invalidation through Laravel `DB::afterCommit()`.
3. Laravel runs that callback after the outermost transaction commits; rollback does not run it. The regression source captures and invokes the callback directly, so actual nested commit and rollback behavior remains for the coordinated framework verification pass.
4. `CompanySubscriptionReadProjectionCache::invalidateCompany()` flushes only the activated company's tag. Source-version keys and current MySQL entitlement checks remain the correctness and authorization boundaries.
5. `ProcessPaymobSubscriptionCallbackInvalidationTest::test_activation_invalidates_the_company_projection_only_after_commit()` captures the after-commit callback, verifies the old company projection remains available before it runs, then verifies it is invalidated when it runs.

## Acceptance

1. Successful activation registers exact-company cache invalidation with Laravel `DB::afterCommit()`; actual nested commit and rollback behavior remains to be verified in the coordinated framework pass.
2. The regression source confirms the old projection remains available until the scheduled callback is invoked, then confirms the callback invalidates it.
3. The existing company-tag boundary preserves other companies' projections.
4. Duplicate, unmatched, failed, refunded, and voided callbacks do not invalidate a projection because they do not produce the `activated` result.
5. Callback correlation, HMAC validation, atomic writes, subscription/plan versioning, billing authorization, mutation entitlement, and financial/provider gates remain unchanged.

## Coding checkpoint — 2026-11-16

- Changed the successful activation path to schedule exact-company cache invalidation with `DB::afterCommit()`.
- Added deferred regression source using a synthetic successful callback and a captured after-commit closure.
- No tests, lint, typecheck, build, browser, API/DB checks, migrations, or Notion updates were run. Only `git diff --check` is permitted for this checkpoint. No commit or push before fresh independent review.
- **Next dependency:** fresh independent source review, followed by the coordinated bulk verification and Owner review.

# PL-14 company subscription callback invalidation after commit

## Brief

- **Task:** Defer Billing projection invalidation caused by successful subscription activation until the enclosing database transaction commits.
- **Base:** `dev` at `96a1a98` (`github/dev`). Preserve the pre-existing untracked `tmp/` tree.
- **Acceptance source:** PL-14 (`Notion task 40036430-8dec-8148-b4d0-c3316c5e00a2`), which requires subscription changes to invalidate affected projections and retains MySQL as the authority.
- **Gap evidence:** `ProcessPaymobSubscriptionCallback::execute()` invalidated the company cache after its repository transaction returned. If that repository transaction is nested in an outer transaction, this clears the projection before the activation is committed.

## Exact dependency chain

1. `ProcessPaymobSubscriptionCallback::execute()` validates and correlates the callback, then asks `CompanySubscriptionProviderCallbackRepository::transaction()` to atomically append callback, period, ledger, and activation changes.
2. Only a successful `activated` result with the exact company ID schedules invalidation through Laravel `DB::afterCommit()`.
3. Laravel runs that callback after the outermost transaction commits; rollback does not run it. The regression source uses a real outer DB transaction and a repository mock that opens the callback's inner transaction, exercising both commit and rollback hooks.
4. `CompanySubscriptionReadProjectionCache::invalidateCompany()` flushes only the activated company's tag. Source-version keys and current MySQL entitlement checks remain the correctness and authorization boundaries.
5. `ProcessPaymobSubscriptionCallbackInvalidationTest` verifies the old projection remains available through the nested transaction, is invalidated after outer commit, survives rollback, and does not invalidate a second company's projection.

## Acceptance

1. Successful activation registers exact-company cache invalidation with Laravel `DB::afterCommit()`; source coverage opens a nested repository transaction under a real outer transaction.
2. The regression source asserts the old company projection remains cached after the inner transaction ends and disappears only after the outer transaction commits.
3. A rollback regression asserts both company projections remain cached, and the commit regression asserts the other company's projection survives activation invalidation.
4. Duplicate, unmatched, failed, refunded, and voided callbacks do not invalidate a projection because they do not produce the `activated` result.
5. Callback correlation, HMAC validation, atomic writes, subscription/plan versioning, billing authorization, mutation entitlement, and financial/provider gates remain unchanged.

## Coding checkpoint — 2026-11-16

- Changed the successful activation path to schedule exact-company cache invalidation with `DB::afterCommit()`.
- Extended deferred regression source with a synthetic successful callback inside a real outer DB transaction and repository-owned nested transaction: commit invalidates company A only after the outer commit; rollback preserves both company A and company B projections.
- No tests, lint, typecheck, build, browser, API/DB checks, migrations, or Notion updates were run. Only `git diff --check` is permitted for this checkpoint. No commit or push before fresh independent review.
- **Next dependency:** fresh independent source review, followed by the coordinated bulk verification and Owner review.

# Independent verification — PL-12 provider-adapter blocker

**Date:** 2026-10-27\
**Revision inspected:** `eacc924a9a18b895b1e87480dfb3854ac8e0a690` (`feature/dashboard-login-action-gates`)\
**Task:** PL-12 subscription-provider adapter; verification only. No task has been marked Done.

## Conclusion

PL-12 remains blocked. There is no accepted checkout/callback-correlation or subscription-period transition contract in the inspected repository. The existing PL-11 foundation intentionally excludes checkout, recurring charges, Paymob callbacks, and entitlement enforcement.

## Independent evidence

- `brief.md` explicitly excludes checkout, recurring charges, and Paymob callbacks. `tasks.md` keeps both pending-checkout/provider-callback records and Paymob connection unchecked pending PL-12 mapping and owner approval.
- The PL-11 schema has `company_subscriptions`, immutable `company_subscription_periods`, and immutable ledger entries. It stores a selected plan version plus supplied `starts_at` and `ends_at`, but has no checkout-request table, provider-callback table, provider order/reference binding, or policy selecting exactly one pending period.
- The only subscription HTTP surface is the authenticated, read-only `GET /api/v1/billing/subscription`. The CompanySubscriptions module contains read access, models, and a read repository only. A focused scan found no Paymob adapter, callback/webhook route, HMAC callback verifier, checkout endpoint, or provider configuration.
- The current [Paymob transaction-callback documentation](https://developers.paymob.com/paymob-docs/manage-callback/transaction-callbacks) describes a server-side POST callback, transaction/order identifiers, HMAC validation, and payment/refund indicators. It does not define Blueprint Authority's internal company, subscription, plan-version, or period correlation—or its commercial state transitions.

## Missing decisions that prevent a safe implementation

1. **Checkout correlation:** immutable checkout-request fields; the exact internal idempotency key and Paymob order/reference; and the rule binding one company, subscription, accepted plan version, and one preselected pending period.
2. **Transition matrix:** authoritative provider event fields and allowed subscription/period/ledger transitions, including duplicates, retries, late success after failure, refunds, voids, captures, partial payments, and out-of-order events.
3. **Period policy:** when a period is created and starts; timezone and calendar semantics for `interval_count`/`interval_unit`; renewal boundary behavior; and overlap/gap policy.
4. **Provider boundary:** approved secret storage and configuration names, callback endpoint exposure, key rotation, and the fail-closed behavior when HMAC configuration is absent.

## Change and check audit

The shared worktree is materially dirty: the entire PL-11 foundation (including its migrations, read route, tests, and this spec directory) is untracked relative to `eacc924`, and `apps/api/routes/api.php` has unrelated unstaged additions. Consequently, current Git state cannot prove who created a file or when. It can establish that the currently present implementation contains no PL-12 adapter, callback route, checkout schema, provider configuration, or activation/renewal transition code.

Commands run from this worktree:

- `git status --short`, relevant `git log`, `git diff --check`, and `git diff --cached --check` — no whitespace errors; no staged PL-12 implementation changes.
- Repository-wide focused static scan over API source, routes, configuration, migrations, tests, contracts, and spec 062 — no PL-12 implementation surface found.
- `composer run test -- tests/Feature/CompanySubscriptions/ReadCompanySubscriptionTest.php tests/Feature/Subscriptions/CompanySubscriptionFoundationTest.php` — passed: 8 tests, 25 assertions on the configured disposable MySQL test database.
- `composer run analyse` — passed: PHPStan 0 errors.

These checks validate the existing foundation and the absence of a PL-12 implementation; they do not select the missing product policy. No production action, provider call/configuration, migration, route, contract, or task-state change was made.

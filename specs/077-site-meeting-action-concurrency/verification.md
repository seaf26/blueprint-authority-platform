# Verification — 2026-10-27, local review pending

- **Scope:** `apps/api/tests/Feature/Site/MeetingMinutesWorkflowTest.php`; no production behavior, migration, workflow contract, dashboard or authorization changes.
- **Race regression:** two independent PHP worker processes use different idempotency command IDs and the same current meeting action and exact uploaded FileVersion. The parent holds the action row lock until both workers are ready, then releases them together.
- **Outcome:** one worker returned `completed`, the other `already-completed`; exactly one completion record, command receipt, Site audit and `site.meeting-action` outbox row remained.

| Command | Result |
| --- | --- |
| `php artisan test tests/Feature/Site/MeetingMinutesWorkflowTest.php --filter=test_competing_mysql_action_completions_commit_once_without_duplicate_audit_or_outbox` | Passed on the configured MySQL test database: 1 test, 20 assertions. |
| `php artisan test tests/Feature/Site/MeetingMinutesWorkflowTest.php` | Passed after final formatting: 7 tests, 98 assertions. |
| `php artisan test` | Passed on the configured MySQL test database: 362 tests, 2,823 assertions, 320.703 seconds. |
| `vendor/bin/phpstan analyse --no-progress --memory-limit=512M tests/Feature/Site/MeetingMinutesWorkflowTest.php` | Passed: 0 errors. |
| `vendor/bin/pint --test tests/Feature/Site/MeetingMinutesWorkflowTest.php` | Passed. |
| `git diff --check -- tests/Feature/Site/MeetingMinutesWorkflowTest.php` | Passed. |

## Broader project checks from the same checkpoint

- The complete web script set passed: 156 tests. The required web foundation subset passed 105/105; Next typecheck and production build passed.
- The full contract script set ran 688 tests: 684 passed and 4 failed. The failures are two PL-01 coverage assertions executed twice (standalone and through the aggregate validator). Each expects zero evidence findings; both receive the same 13 accepted-pin mismatches for EV-TENDER, EV-CONTRACTS and EV-SITE. The findings match `npm run validate`; accepted evidence pins were not changed.
- The broad contract suite result does not change this task's scope and is not evidence that those pins may be edited. PL-01 evidence reconciliation and owner review remain open.

The initial focused run revealed only missing PHPDoc value types in the new test helper; exact array shapes were added and PHPStan then passed. The complete configured MySQL API suite now also passes. This task proves the targeted concurrent completion case only. BA-E13/E-05, meeting collection reads, and Seaf's requested end review remain open. No story is Done; no commit, push, merge or deployment occurred.

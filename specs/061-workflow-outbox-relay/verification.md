# Workflow outbox relay — verification

## Implementation

- Added a MySQL migration for relay availability and lease fields to existing `outbox_messages`.
- Added `outbox:relay`. It claims at most 500 due rows per run using `FOR UPDATE SKIP LOCKED`, a unique claim token, and a five-minute recovery lease. Successful dispatch sets `published_at`; failures are retried with capped exponential backoff and a generic error string.
- Added the immutable `WorkflowOutboxMessagePublished` event, carrying the original event ID/type/version/scope and payload. The default bus refuses to acknowledge records until a listener exists. Event consumers must deduplicate on the stable ID because a crash after dispatch and before acknowledgement can result in a repeated event.
- Added `WorkflowEventInbox::consume`, which records a unique `(consumer_id, event_id)` receipt and runs a database-only callback in the same MySQL transaction. If the effect fails, the receipt rolls back so the event can be retried; duplicate source IDs do not rerun that consumer callback.
- The relay command is registered once per minute with `withoutOverlapping()` and
  `onOneServer()` against the configured shared database cache. It was not run
  against the development database. The schedule dispatches internal consumers
  only; no email/provider or separate worker is enabled.

## Checks

- Initial focused MySQL test run failed because `outbox:relay` and the event bus were absent (expected RED).
- `vendor/bin/phpunit tests/Feature/Foundation/WorkflowOutboxRelayTest.php`: 5 tests, 30 assertions passed.
- `vendor/bin/phpunit tests/Feature/Foundation/WorkflowEventInboxTest.php`: 2 tests, 10 assertions passed.
- `vendor/bin/phpunit tests/Feature/Foundation/WorkflowOutboxSkipLockedTest.php`: 1 test, 9 assertions passed on MySQL. A held row lock was skipped by a competing relay connection; after release, the event was published once and the attempt count remained one.
- Simulated listener success is acknowledged once. Missing consumer and thrown handoff remain pending, failure text is redacted, retry succeeds after the infrastructure backoff, and an expired lease is reclaimable.
- Fresh full API suite: `php artisan test` — 224 tests, 1,385 assertions passed on MySQL. `composer run format:check` passed; `composer run analyse` passed with 0 errors; repository-level `git diff --check` passed. Both relay/inbox migrations are applied to the local MySQL database; API health returns 200.
- `contracts/scripts/validate-phase-integration.mjs` passed.
- Full aggregate contract regression: 360 passed, 2 failed (362 total) because accepted Tender evidence EV-TENDER/BA-T09 criteria 1, 3, and 4 reference stale/fabricated API operations. The aggregate validator reports the same three coverage findings. Accepted pins were not edited.

## Remaining proof and limits

- No external channel/provider, external send, reminder schedule, or provider
  delivery-status lifecycle is included. Database-only in-app materializers may
  consume explicit intents under their own current-authority rules.
- The full contracts rerun remains review-blocked by the previously recorded PL-01 Tender API-pin findings; accepted evidence pins were not changed.

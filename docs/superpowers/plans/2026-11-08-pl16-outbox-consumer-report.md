# PL-16 Outbox Consumer Checkpoint

- **Task:** PL-16 durable in-app outbox-consumption checkpoint.
- **Revision:** `5470a1ddabdfa7f816a6e1d375bc1f9bcc1df6c3` on `feature/blueprint-completion`.
- **Scope:** Reconcile the existing transactional outbox relay and inbox with the persisted Site in-app inbox. Existing dirty work and `tmp/` were preserved.
- **Acceptance sources:** approved full-completion plan; live PL-16 task record fetched 2026-11-08; `specs/011-notification-contracts/spec.md`; existing Foundation relay/inbox and Site notification sources.

## Evidence map

| Requirement | Existing evidence | This checkpoint |
| --- | --- | --- |
| Durable post-commit event | `outbox_messages` is written with workflow state in producer transactions; `RelayWorkflowOutbox` uses lease-based claims, backoff, and a stable `event_id`. | Confirmed; unchanged. |
| Retry-safe consumer effect | `WorkflowEventInbox` stores a `(consumer_id, event_id)` receipt and rolls it back with a failed database-only consumer transaction. | Confirmed; unchanged. |
| Site in-app notice | `site_notifications` has recipient-scoped persistence, a unique dedupe key, `read_at`, and current-permission/appointment checks at list/open/read. | Confirmed; unchanged. |
| Event-to-notice materialization | Existing Site producers record their recipient-specific inbox rows inside the source transition transaction. Their generic outbox payloads do not contain a complete notice intent. | Blocked safely; no generic consumer registered. |

## Accepted boundary and exact blocked slice

The current `workflow.transition.committed` payloads do not provide the invariant a durable notification consumer needs: exact recipient account(s), contract scope for the target, category/title/target path, required permission, appointment requirement, discipline, or a versioned recipient-routing authority. Several Site transitions expose only source/result/scope metadata; recipient selection currently exists in the source service and is committed directly to `site_notifications`.

The Foundation relay has one event class for all outbox rows. Its event bus acknowledges a row after any listener handles `WorkflowOutboxMessagePublished`; it has no event-type/consumer routing contract. Registering a generic Site listener would therefore either acknowledge unrelated events, retry unsupported events indefinitely, or infer recipient policy. None of those outcomes is accepted for PL-16.

The safe subset is preserved: Site events remain pending when no internal consumer is registered, and existing direct Site in-app persistence continues to be transactional and deduplicated. The added relay regression exercises that generic no-listener path; it does **not** prove recipient-binding validation, because no notification consumer exists to evaluate those fields. Recipient-binding rejection remains unimplemented until an explicit, approved notification-intent/recipient contract and event routing semantics exist.

## Exact changed paths

- `apps/api/tests/Feature/Foundation/WorkflowOutboxRelayTest.php` — added a regression asserting that an unhandled Site workflow event is not acknowledged or materialized into `site_notifications` when no internal event consumer is registered. The test does not exercise field-level recipient validation.
- `docs/superpowers/plans/2026-11-08-pl16-outbox-consumer-report.md` — this checkpoint report.

## Tests and checks

- Added `test_unhandled_site_event_stays_pending_when_no_internal_consumer_is_registered`.
- Tests and database commands were **not run**, as instructed; the coordinated bulk pass remains deferred.
- `php -l apps/api/tests/Feature/Foundation/WorkflowOutboxRelayTest.php` — passed.
- `git diff --check -- apps/api/tests/Feature/Foundation/WorkflowOutboxRelayTest.php` — passed.
- Report trailing-whitespace check — passed.

## Remaining gaps

PL-16 remains in progress. An approved notification-intent event shape must bind recipient routing and content to the exact source/version/scope; the relay must route events to declared consumers without acknowledging unrelated rows; a database-only consumer must record per-recipient delivery attempts and receipt state atomically with its inbox effect; and current source/recipient authority must be rechecked at delivery and opening. External email, provider delivery, real-time provider activation, and scheduled relay execution remain paused or unimplemented. No external notice was sent.

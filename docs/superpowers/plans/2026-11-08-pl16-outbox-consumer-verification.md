# PL-16 Outbox Boundary Verification

- **Task:** Fresh independent verification of the PL-16 fail-closed outbox boundary.
- **Revision:** `5470a1ddabdfa7f816a6e1d375bc1f9bcc1df6c3` on `feature/blueprint-completion`.
- **Reviewed paths:** `apps/api/tests/Feature/Foundation/WorkflowOutboxRelayTest.php` and `docs/superpowers/plans/2026-11-08-pl16-outbox-consumer-report.md`. The requested `Feature/Workflow/` path does not exist in this checkout; the changed test is under `Feature/Foundation/`.

## Finding

The added test inserts a Site-shaped outbox row with no notice intent and observes that the relay leaves it unpublished, increments attempts, records the generic retry error, and creates no `site_notifications` rows. However, it registers no listener. `LaravelWorkflowOutboxEventBus` therefore rejects the handoff before any recipient-binding logic could run. This outcome is identical for every event with no registered listener, so the test does not prove that an event lacking recipient, target, permission, or contract bindings is rejected by a notification consumer.

The report correctly identifies the missing approved recipient/event invariant and explains why a generic listener is unsafe: the relay publishes one event class for all event types and acknowledges after any listener returns. It also keeps email/provider delivery paused and does not claim PL-16 complete. I corrected the test name and report wording so they claim only the generic no-listener retry behavior; the report now explicitly says field-level recipient validation is unimplemented.

The requested field-level assertion cannot be independently established until a consumer contract and event routing behavior exist. Faking a consumer in this test would encode behavior that production does not implement.

## Test and check status

- Tests and database commands were not run, as instructed.
- `php -l apps/api/tests/Feature/Foundation/WorkflowOutboxRelayTest.php` — passed.
- `git diff --check -- apps/api/tests/Feature/Foundation/WorkflowOutboxRelayTest.php` — passed.
- Report whitespace check — passed.

## PL-16 state

PL-16 remains In progress. The generic notification consumer and recipient binding are still blocked on an approved event/recipient-routing contract. Email and provider delivery remain paused.

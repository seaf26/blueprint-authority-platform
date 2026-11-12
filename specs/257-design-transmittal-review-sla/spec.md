# D-03 — Design transmittal review SLA

## Scope

Issued transmittals retain their existing project-sequential number. Owner Document Controller receipt remains a separate timestamp and creates the existing reviewer assignments. When a positive elapsed-seconds duration is explicitly configured for the project, receipt snapshots that duration and computes a due time from the server receipt time. The assigned review queue reports `within-sla` or `overdue`; overdue is informational and never changes receipt state or approves a revision.

An absent or nonpositive setting is treated as unset: receipt and assignment remain available, due time is null, SLA status is `not-configured`, and the overdue flag is null. No duration is defaulted. Configuration is per project, stored separately from immutable receipt snapshots, and expressed as elapsed seconds; business-hour calendars are not inferred.

## Authority and integration boundary

The configuration command requires the explicit project-scoped `design.transmittal.sla.configure` action grant. No role is mapped to that permission, no permission is seeded or issued by this feature, and no default duration exists. The command accepts no account or grant target, so it cannot self-grant. Existing Owner receipt and assigned review-queue reads continue to work while the setting is unset. Configuration changes are versioned, idempotent, audited, and written to the outbox in the same transaction.

Reviewer assignments and the queue are projections only; this feature does not deliver notifications.

## Regression sources

- Unconfigured receipt keeps reviewer assignment and records no due time or overdue classification.
- A configured duration starts at receipt, is persisted with its due timestamp, and the queue flags it overdue after the due time while retaining `under-review` state.
- Unsetting the explicitly configured project duration after receipt does not rewrite that receipt's duration or due-time snapshot; the assigned queue still reports it overdue without changing the review state.
- A caller without the explicit scoped action grant is denied, while a caller with that grant can configure or explicitly unset the project value.
- An overdue transmittal creates no CEO decision or approval transition.
- When current reviewer authorization is denied, the Web review-queue projection returns `inaccessible` with no queue items, so a previously visible assignment is not retained as stale data.

## Dashboard presentation checkpoint — 2026-11-11

The assigned-review BFF now validates and preserves the API's duration, due timestamp, SLA status, and nullable overdue flag as one coherent tuple. The Owner Technical Reviewer queue displays localized `not-configured`, `within-sla`, and `overdue` states and formats the due timestamp using the project's locale and timezone. Overdue remains informational and does not change the under-review badge or any decision state. Arabic copy no longer implies a business-hours calendar is required.

Regression sources were added to the dashboard-data and Design transmittal localization suites. No checks or browser walkthroughs were run; include them in the coordinated web verification and D-03/W-05 browser walkthrough.

Checks are deferred to the coordinated verification pass.

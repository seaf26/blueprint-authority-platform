# D-03 — Design transmittal review SLA

## Scope

Issued transmittals retain their existing project-sequential number. Owner Document Controller receipt remains a separate timestamp and creates the existing reviewer assignments. When a positive elapsed-seconds duration is explicitly configured for the project, receipt snapshots that duration and computes a due time from the server receipt time. The assigned review queue reports `within-sla` or `overdue` and displays a localized remaining or overdue duration derived from that persisted due timestamp. The due date and received age remain visible; overdue is informational and never changes receipt state or approves a revision.

An absent or nonpositive setting is treated as unset: receipt and assignment remain available, due time is null, SLA status is `not-configured`, and the overdue flag is null. No duration is defaulted. Configuration is per project, stored separately from immutable receipt snapshots, and expressed as elapsed seconds; business-hour calendars are not inferred.

## Authority and integration boundary

The configuration command requires the explicit project-scoped `design.transmittal.sla.configure` action grant. No role is mapped to that permission, no permission is seeded or issued by this feature, and no default duration exists. The command accepts no account or grant target, so it cannot self-grant. Existing Owner receipt and assigned review-queue reads continue to work while the setting is unset. Configuration changes are versioned, idempotent, audited, and written to the outbox in the same transaction.

Reviewer assignments and the queue are projections only; this feature does not deliver notifications.

## Regression sources

- Unconfigured receipt keeps reviewer assignment and records no due time or overdue classification.
- A configured duration starts at receipt, is persisted with its due timestamp, and the queue flags it overdue after the due time while retaining `under-review` state.
- The assigned queue renders a localized remaining or overdue duration from the exact persisted due timestamp; it retains the received age, due date, and categorical SLA badge.
- When `reviewDueAt` is null, the assigned queue renders no remaining/overdue duration.
- Unsetting the explicitly configured project duration after receipt does not rewrite that receipt's duration or due-time snapshot; the assigned queue still reports it overdue without changing the review state.
- A caller without the explicit scoped action grant is denied, while a caller with that grant can configure or explicitly unset the project value.
- An overdue transmittal creates no CEO decision or approval transition.
- When current reviewer authorization is denied, the Web review-queue projection returns `inaccessible` with no queue items, so a previously visible assignment is not retained as stale data.

## Dashboard presentation checkpoint — 2026-11-12

The assigned-review BFF validates and preserves the API's duration, due timestamp, SLA status, and nullable overdue flag as one coherent tuple. The Owner Technical Reviewer queue displays localized `not-configured`, `within-sla`, and `overdue` states, formats the due timestamp using the project's locale and timezone, and derives a localized remaining or overdue duration from the persisted `reviewDueAt`. A null due timestamp produces no duration label. The received age and categorical SLA badge remain visible. Overdue remains informational and does not change the under-review badge or any decision state. Arabic copy no longer implies a business-hours calendar is required.

Regression sources cover configured and unset due timestamps, bilingual duration labels, and natural-direction presentation. Duration uses whole absolute seconds, selects the unit after flooring, and floors unit remainders (3,601 seconds renders 1 hour; 86,401 seconds renders 1 day). Exact equality renders localized “Due now”; positive and overdue intervals under 60 seconds use separate localized less-than-a-minute phrases. A null due timestamp still renders no duration. `git diff --check` and parser syntax checks only; no tests, lint, typecheck, build, database, or browser checks were run. Include these sources in the coordinated web verification and D-03/W-05 browser walkthrough.

The duration calculation and number formatting are implemented by the pure `apps/web/src/lib/i18n/review-duration.mjs` helper with an explicit reference timestamp. The deferred `.mjs` regression imports and calls that helper directly for hour/day flooring, exact due time, under-minute remaining and overdue intervals, and a null due timestamp. Localized display labels remain in the EN/AR dashboard dictionary. `git diff --check`, Node syntax checks, and parser-only TypeScript syntax checks passed; no tests, lint, typecheck, build, database, or browser checks were run.

Checks are deferred to the coordinated verification pass.

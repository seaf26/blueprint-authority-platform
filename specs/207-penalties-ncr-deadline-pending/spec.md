# P-04 — NCR response-deadline Pending event

## Scope

Create an idempotent, append-only Penalties Pending event from an overdue manual NCR response deadline. The Site-owned response and deadline history remains authoritative. A timely Contractor response ends the response clock and suppresses the missed-response event even when Consultant review or closure occurs later.

## Fail-closed business inputs

- An exact operative rule/version must be supplied by the signed Contract source and its signature must be verified by the owning Contracts interface.
- The operative rule must supply a configured positive cap and currency. Neither may be inferred from the issued Tender document preview.
- Missing signed Contract rule/version or cap means the detector returns unavailable and persists no event or accrual.
- No formula, grace interval, calendar, rate, liable-party value, or amount is introduced by this slice.
- The event stays `Pending`; it is not an approval, application, deduction, or ledger entry. Contractor IPC and Consultant fee-adjustment ledgers remain separate.

## Identity and retry behavior

The event key is NCR identity/version + deadline identity/version + signed Contract identity/version + rule identity/version. Replays with the same facts return the original event. Replays with changed immutable facts fail closed. Original and effective deadline, detection time, response history, cap, and exact rule/Contract versions are retained in append-only storage.

## Integration boundary still required

The current checkout exposes Tender-issued penalty-rules provenance and Site read projections, but no Contracts published source for the signed operative penalty rule/cap. The existing candidate projection is read-only and must not create state during a GET. A future Contracts interface and runtime invocation must pass verified source facts into `RecordNcrDeadlinePendingEvent`; until then no production call path can produce events. Site response/deadline outbox coverage must also feed the detector with exact response history so retry ordering cannot convert a timely response into a missed deadline.

No route is added by this slice. If a detector invocation is exposed over HTTP, scheduled, or delivered through a new cross-module event, route/schedule and source-interface work must be reviewed separately.

## Later Consultant review regression — 2026-11-12

- Added an unrun source regression to `ExecutionAppointmentLookupTest::test_owner_sla_history_keeps_the_original_breach_visible_after_a_later_grade`: the Contractor response is submitted before the deadline, then a Consultant closure decision is recorded the following day. The candidate projection must still report `response_was_timely: true` and `event_status: no-missed-response`.
- `RecordNcrDeadlinePendingEventTest::test_it_requires_late_response_and_an_exact_signed_rule_with_a_configured_cap` separately verifies that a timely response history cannot create a Pending event. The API integration and detector remain disconnected pending the Contracts signed-rule source and approved invocation path; no event is claimed as runtime-verified here.
- No liability, amount, deduction, ledger posting, formula, or payment effect was added. Tests were not run for this checkpoint.

## NCR revision identity index correction — 2026-11-12

The Pending-event service already keys retries by NCR record **and business version**, but the database unique index omitted the NCR version. Added a forward migration to align the index with the full immutable identity; rollback refuses to collapse events if distinct NCR revisions now share the legacy key. Added a deferred regression source asserting that the same NCR at a new business version creates a separate Pending event. No tests or migrations were run. The event remains non-financial and unavailable without the exact signed rule/cap input; source-registration and invocation gates remain open.

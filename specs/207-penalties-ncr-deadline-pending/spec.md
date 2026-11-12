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

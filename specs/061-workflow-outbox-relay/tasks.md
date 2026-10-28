# Tasks — Workflow outbox relay

- [x] Add retry and lease state to the existing MySQL outbox.
- [x] Add a stable internal event DTO and listener-backed event bus.
- [x] Add a bounded relay command with MySQL `SKIP LOCKED`, leases, retry backoff and redacted failure state.
- [x] Add a per-consumer MySQL inbox receipt so a repeated event ID runs a database-only consumer effect once, and roll back the receipt with failed effects.
- [x] Verify publish-once, no-consumer failure, retry/recovery, rollback silence, inbox deduplication and stable source event IDs against MySQL.
- [x] Verify simultaneous worker claims under a controlled multi-connection MySQL test.
- [ ] Add approved Communications consumers after recipient and delivery routes are settled.
- [x] Run fresh full API suite, Pint and PHPStan after the slice.
- [x] Run the phase integration fixture gate after the slice.
- [ ] Resolve or review the existing stale accepted Tender evidence pins; do not edit them in this slice.
- [ ] Owner review of the exact local result.

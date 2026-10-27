# Tasks — Tender Contractor registration

- [x] Add the registration and idempotency receipt tables.
- [x] Add a thin HTTP controller, service and scoped repository for registration.
- [x] Enforce current Contractor company type, exact `contractor-contracts-manager` role plus tender grant, package state/version, and duplicate denial.
- [x] Commit registration, receipt, audit, and outbox event atomically.
- [x] Verify the focused MySQL registration and retry tests.
- [x] Verify the full MySQL API suite, PHPStan, Pint and diff check after integration.
- [ ] Continue Tender prequalification and later bid/award dependencies; Owner review remains pending.

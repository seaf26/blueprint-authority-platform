# Tasks — Tender Contractor registration

- [x] Add the registration and idempotency receipt tables.
- [x] Add a thin HTTP controller, service and scoped repository for registration.
- [x] Enforce current Contractor company type, exact `contractor-contracts-manager` role plus tender grant, package state/version, and duplicate denial.
- [x] Commit registration, receipt, audit, and outbox event atomically.
- [x] Verify the focused MySQL registration and retry tests.
- [x] Verify the full MySQL API suite, PHPStan, Pint and diff check after integration.
- Tender registration and prequalification submission, review, evidence access, and dashboards have local implementation evidence in `specs/060-tender-qualification-runtime/`; Owner review remains pending. Tender opening, award, and later contract dependencies remain separate open work.

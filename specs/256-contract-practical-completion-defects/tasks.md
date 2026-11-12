# BA-F16 correction authorization follow-up

- [x] Share one per-defect correction predicate between the completion workspace projection and the transactional command.
- [x] Re-read and require the latest effective certificate ID/version in the correction transaction before any correction, receipt, audit, or outbox write.
- [x] Add API regression source for stale and unapproved certificate sources with no correction, command receipt, audit, or outbox side effects.
- [x] Preserve Contractor capability cases and add Owner capability/write coverage for Owner-responsible versus Contractor-responsible defects.
- [ ] Run the deferred Contracts/API suite and independent review in the coordinated bulk pass; keep M-05/W-04 open until acceptance evidence and Owner review are complete.

Checks for this coding slice are limited to PHP syntax parsing and `git diff --check`; no test, lint, typecheck, build, database, browser, or validator command is authorized here.

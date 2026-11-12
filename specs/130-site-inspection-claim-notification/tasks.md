# Site inspection claim notification — task checklist

- [x] Confirm BA-E02 gap and inspect submission, appointment-source, grant-candidate, notification and inbox-read interfaces.
- [x] Record scope, recipient rules, fixture/data path, synthetic login source, files and deferred verification in `spec.md`.
- [x] Add a Contracts-owned read-only projection of currently appointed Execution Consultant companies.
- [x] Update the existing Payments test adapter to delegate the added Contracts projection.
- [x] Notify only current, appointed, discipline-matched Site Engineers with `site.ir.claim` after a committed inspection submission.
- [x] Bind inbox visibility to submitted state, exact recipient, current grant/appointment and discipline.
- [x] Add API regression sources for allowed, mismatched, revoked, replay and rollback paths; do not run during coding.
- [x] Update BA-E02 local evidence without changing tracker status.
- [x] Defer MySQL, static and browser verification to the bulk phase.

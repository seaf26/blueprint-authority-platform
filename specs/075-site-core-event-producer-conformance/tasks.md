# Tasks

## SITE-CORE-EVENT-PRODUCER-CONFORMANCE-01 — active; environment-gated

- **Starting revision:** `eacc924a9a18b895b1e87480dfb3854ac8e0a690` on `feature/dashboard-login-action-gates`.
- **Owned files:** `apps/api/app/Modules/Site/Events/SiteCommittedEventEnvelope.php`, `apps/api/app/Modules/Site/Services/SubmitSiteInspection.php`, `apps/api/tests/Unit/Site/SiteCommittedEventEnvelopeTest.php`, `contracts/scripts/validate-site-runtime-envelope.test.mjs`, and `specs/075-site-core-event-producer-conformance/{spec,plan,tasks,verification}.md`.
- **Required contracts:** `contracts/schemas/site-contracts.schema.json` `$defs.SiteCommittedEvent`; `contracts/openapi/phases/site.yaml`; `specs/008-site-contracts/spec.md`; existing Site source and authorization module contracts.
- **Checks:** pure PHPUnit RED/GREEN; Node 22 composed-schema test; `node --test scripts/validate-site.test.mjs`; `node scripts/validate-site.mjs`; Pint; PHPStan; `git diff --check`.
- **Next dependency:** a safely isolated disposable MySQL test environment for persisted submission evidence, plus an approved Grade C/D event-payload mapping. Do not reset or repair the shared schema; no story is Done.

### Checkpoint log

- Read-only inventory found 17 Site `workflow.transition.committed` emitters. `SiteCommittedEvent` authorizes only `site.ir.submit`, `site.ir.claim`, `site.ir.grade-a`, `site.ir.grade-b`, `site.ir.grade-c`, `site.ir.grade-d`, and `site.ncr.close` with producer `site-contract` / `1.0.0` and source types `inspection-request`/`ncr`.
- Submission, Grade C, and Grade D use contract-listed transitions but initially use producer `site` / `0.1.0`; claim is already aligned. The composed envelope validates submission but rejects Grade C/D for their existing additional link fields. Other emitters use transitions outside that envelope and are not changed by this task.
- RED/GREEN completed with a database-free PHPUnit test for the new envelope helper. The helper pins committed-event metadata without changing a valid submission payload; a Node 22 AJV test validates that representative event against the composed `SiteCommittedEvent` schema.
- Only submission calls the helper. Grade C/D were restored to their original events; their producer alignment is blocked by missing approved payload mapping, not hidden by removing links/evidence.
- Docker remains unavailable and the shared MySQL schema remains incomplete. No shared schema action was taken; a real-MySQL submission rerun remains an end-of-goal verification dependency. This task remains review pending, not Done.

### 2026-10-28 — persisted MySQL conformance recheck

- DBngin MySQL was available, so the earlier container/service limitation was unnecessary. Against a dedicated disposable database, the complete `ExecutionAppointmentLookupTest.php` passed **70 tests / 906 assertions**. The linked-answer submission assertion confirms the actual persisted outbox uses `site-contract` `1.0.0` and remains within the pinned shared envelope.
- The linked RFI-answer ref remains in the immutable inspection source, scoped read projection and audit. It is intentionally absent from the event payload because the accepted shared envelope rejects unlisted payload properties. The Site schema test passes valid events and rejects that extra property.
- Focused Site runtime-envelope and Site contract validation passed **35/35**. The disposable schema was dropped and verified absent after the run. Grade C/D payload mapping and owner review remain open; no Site story is marked Done.

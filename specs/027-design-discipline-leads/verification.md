# Task 027 — verification checkpoint

**Status:** partial BA-D01 runtime implemented locally; owner review pending. The story and Design phase remain open.

## What changed

- Added a project Design register read endpoint. It lists all five disciplines, marks missing leads as `not_configured`, and includes the approved seven MEP children. It does not invent a project lead.
- Added a lead-assignment endpoint. It requires the proposed `design.discipline.configure` permission on the exact project, a current Design appointment, and the `consultant-project-director` role.
- A selected lead must already have the project-scoped `design.drawing.register` grant, the `consultant-discipline-engineer` role, and a matching active Design appointment. The command creates a separate discipline assignment; it does not create an Identity grant.
- Project register updates use expected record versions, reject changes to frozen packages, and retain command receipts so identical retries return the original result while changed reuse is rejected.
- Design state, audit, typed v2 outbox event, command receipt, and assignment update are written inside one database transaction.
- Added Design OpenAPI operations and the `design.discipline.configure` action role mapping. Seaf's 2026-11-10 standing authorization accepts this ID for the bounded D-01 project configuration flow; the current project-scoped grant, Consultant Project Director role, and active Design appointment are still required. The implementation never issues or broadens a grant.

## Evidence

- TDD red: lead assignment tests failed before the route and table existed.
- Focused: `cd apps/api && php artisan test tests/Feature/Design/DesignDisciplineLeadAssignmentTest.php` — 9 tests / 51 assertions passed.
- Full API: `cd apps/api && php artisan test` — 94 tests / 316 assertions passed.
- `cd apps/api && ./vendor/bin/pint --test` — passed.
- `cd apps/api && ./vendor/bin/phpstan analyse --memory-limit=1G` — passed, 0 errors.
- `cd contracts && node scripts/validate-design.mjs` — passed.
- `cd contracts && npm run lint:openapi` — passed for 9 public documents. Existing warning: the foundation health operation has no 4xx response; local Node.js 20 also receives an upstream deprecation notice.
- `git diff --check` — passed. Route listing shows four Design routes: catalog read, project register read, lead assignment, and drawing registration.
- Tests use SQLite. MySQL behavior is unverified; Docker is installed but the local daemon is not running, so no disposable MySQL service was available.

## Remaining BA-D01 work

- No dependency record, owner/responsible person, or resolution history API exists. AC3/AC4 remain open; the closure role/action must be specified before adding it.
- Optional concept-gate project setting is not implemented.
- The permission-ID approval gate for `design.discipline.configure` is cleared under Seaf's standing 2026-11-10 authorization. The live scope/role/appointment checks remain mandatory; this does not resolve Lead Architect read/write rights or dependency closure authority.
- A separate source-only slice now covers a Lead Architect reading all five disciplines only with an explicit project-scoped `design.workspace.read` + `ALL_DISCIPLINES` grant and current Design appointment. That grant does not enable lead assignment. The test is unrun; see [spec 221](../../specs/221-design-lead-architect-read-scope/spec.md). Grant-provisioning authority and other Lead Architect rights remain undecided.
- No connected Design dashboard screen exists.
- D-01 has four acceptance criteria and remains **Unverified**. Do not mark the story or phase Done.

## Next

Continue with Design dependency records after the explicit closer authority is resolved, then connect the register view to the dashboard. Keep all work local for review.

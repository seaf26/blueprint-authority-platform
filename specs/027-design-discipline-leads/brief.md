# Task 027 — Project Design register and lead assignment

**Status:** active local implementation; exact result awaits owner review.

## Goal and source

Implement the BA-D01 project register slice using the approved story, DES-01 v1, PL-01.4C role matrix, and the exact vocabulary/role IDs already in `contracts/schemas/design-discipline.schema.json` and `contracts/schemas/design-fixture.schema.json`. Current base is `eacc924a9a18b895b1e87480dfb3854ac8e0a690` on `feature/dashboard-login-action-gates`. Preserve all existing changes.

## Permission proposal for review

The role matrix explicitly gives `consultant-project-director` project Design discipline/coordination scope, but does not define its action identifier. This implementation uses `design.discipline.configure`. Every setup command must have this current project-scoped grant and a matching active Design appointment; no other role can configure. **Owner authorization (2026-11-10):** Seaf's standing instruction to approve the implementation/prerequisite gates for the full project accepts this permission ID for the bounded D-01 project configuration flow. The grant must still be issued through the normal current-access process; code does not create or expand Identity grants. Lead selection never creates or expands Identity grants.

## Required behavior

- Persist the five project-specific discipline rows, each with `draft` or `frozen` package state and an optional separately assigned lead. Missing rows read as unconfigured; do not fabricate a lead.
- Assign a lead only when the target is an active customer account with an active, project-scoped `design.drawing.register` grant and a matching active Design appointment. Persist the separate discipline assignment needed by drawing registration.
- Freeze status is read-only in this task. A setup command cannot edit an already frozen package.
- Keep the approved seven MEP subdisciplines visible from the catalog; no unapproved per-child business status is added.
- Write Design audit and typed outbox event in the same MySQL transaction as setup changes.
- Do not implement dependency close authority here. BA-D01 AC3/AC4 require a separate explicit closer permission mapping and must remain open until specified.

## Checks

TDD feature tests for target-account eligibility, wrong role/scope/appointment, replacement/version conflict, frozen-state denial, idempotent retry, and audit/outbox persistence; then full API tests, Pint, PHPStan, Design validator, OpenAPI lint, and `git diff --check`. Tests use SQLite; report MySQL limitations.

## Next

Review the candidate permission ID, then implement dependency record/close using the approved explicit authority. Connect the Design dashboard only after project register reads are real.

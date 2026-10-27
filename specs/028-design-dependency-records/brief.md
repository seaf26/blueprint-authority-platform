# Task 028 — Design coordination dependency records

**Status:** active local implementation; owner review pending.

## Goal and authority

Implement BA-D01 AC3's open blocker record and project-scoped read path using the approved BA-D01 story, DES-01 v1, and PL-01.4C role matrix. Preserve all work on `feature/dashboard-login-action-gates` at current local base `eacc924a9a18b895b1e87480dfb3854ac8e0a690`.

## Candidate action mapping for review

The approved role matrix assigns disciplines/coordination to `consultant-project-director`; the exact permission IDs remain unselected. Use candidate `design.dependency.record`, require it on the exact project with a matching active Design appointment and the exact Project Director role. No close action is exposed because the authorized closer is unresolved. The candidate ID is not considered an accepted permission contract.

## Required behavior

- Record distinct upstream and blocked codes from the approved five-discipline vocabulary, a nonempty reason, and a responsible customer account; new dependencies start `open`.
- A responsible account must already be authorized to read the exact project's Design workspace. Assignment never creates or widens Identity grants.
- Read dependencies only through the current scoped `design.workspace.read` permission. The Owner company is validated against the project's authoritative Owner company and needs no Design Consultant appointment; other companies need a matching active Design appointment.
- Identical command retries return the original dependency; changed reuse is rejected. Persist dependency, Design audit, command receipt, and typed outbox event in one transaction.
- Do not infer graph-cycle rules, auto-close, dependency blocking at freeze, or who may close. No close route is included in this slice.

## Checks

TDD tests for exact roles/scopes/appointments, Owner and Consultant read access, owner-account authorization, invalid/same discipline, retry behavior, and atomic audit/outbox. Then full API suite, Pint, PHPStan, Design validator, OpenAPI lint, route check, and `git diff --check`. Tests may use SQLite; MySQL is required before claiming database-specific behavior.

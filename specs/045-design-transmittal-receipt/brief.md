# Task 045 — Record Owner receipt and assign reviewers

- **Task:** Implement the next Design transmittal slice: Owner Document Controller records receipt and assigns one or more eligible Owner Technical Reviewers; assigned reviewers can read their exact package references in a project-scoped review queue.
- **Current revision:** `eacc924a9a18b895b1e87480dfb3854ac8e0a690` plus preserved uncommitted local work.
- **Requirements:** Approved DES-01; Phase 1 D-03; BA-D05 AC01, AC03 and AC05; receipt transition and exact package in `contracts/fixtures/design.fixture.json` and `contracts/openapi/phases/design.yaml`.
- **Confirmed behavior:** Store receipt time separately from sent time; receipt status is `under-review`; only the current Owner Document Controller can receive; reviewers are selected from active Owner Technical Reviewer project grants; their queue shows the exact issued revision and cover-letter FileVersion IDs without exposing private storage metadata.
- **Deferred:** BA-D05 AC02 and AC04 (SLA due time, elapsed/remaining/overdue display) remain blocked on the unresolved review duration/calendar. No clock starts. Reviewer aggregation/approval rules remain undecided. Actual notification delivery and private file viewing are not implemented by this task.
- **Owned files:** Design receipt persistence/service/repository/controllers/tests/routes, contract additions, and task evidence. No cross-module table writes; Identity authority is read through its public service.
- **Checks:** TDD feature tests; API suite, Pint, PHPStan; OpenAPI lint and contract validation; isolated SQLite migration/rollback/reapply; `git diff --check`.
- **Next dependency:** Owner review of the exact local result; then the Design comment/response/closure loop. SLA remains an explicit product decision before implementing clock calculations.
- **Checkpoint:** Implementation in progress; no commit, push, merge, or deployment.

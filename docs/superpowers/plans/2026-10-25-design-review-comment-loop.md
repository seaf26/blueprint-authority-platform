# Design Review Comment Loop Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement BA-D07 through BA-D09 comment raising, consultant response/resolution, and Owner close/dispute behavior.

**Architecture:** Design owns comment records and state transitions. Identity supplies current scoped role and appointment checks; Design repositories scope comment, drawing, revision, transmittal, and reviewer-assignment lookups. Each state change, audit, and internal Communications outbox event commits in one MySQL transaction.

**Tech Stack:** Laravel 12, PHP 8.3, MySQL, Laravel Passport, PHPUnit, OpenAPI 3.1, JSON Schema.

**Spec:** `specs/048-design-review-comment-loop/brief.md`; approved Notion BA-D07, BA-D08, BA-D09 and DES-01 v1.

## Global Constraints

- Preserve all current local and untracked work.
- Recheck current Identity grant, appointment, reviewer assignment, record scope, and separation of duties for every protected command.
- Only exact revision IDs are accepted; expose no file locator or object metadata.
- MySQL is authoritative; do not deliver real notifications or activate external providers.
- Do not add the unresolved review SLA/calendar or invent comment-cycle limits.
- No commit, push, merge, or deployment in this slice.

## Review Focus

- Guessed comment/revision IDs must not reveal another project's record.
- A stale concurrency version or changed command retry must not mutate state.
- A resolve command without both a response and same-drawing correcting revision must fail.
- Consultant or unassigned Reviewer attempts to close/dispute must be denied.
- Outbox insertion must roll back with a failed state transition.

---

### Task 1: Comment raise and scoped register

**Files:** Create Design comment DTO/model/repository/service/controllers, migration, and `tests/Feature/Design/DesignCommentWorkflowTest.php`; modify Design provider, `routes/api.php`, Design OpenAPI/schema/fixture validator; update task evidence.

**Interfaces:** `DesignCommentService::raise(User $user, string $projectId, string $revisionId, array $input): array`; repository lookups must take project ID and exact IDs. `POST /api/v1/projects/{projectId}/design/revisions/{revisionId}/comments`; `GET /api/v1/projects/{projectId}/design/comments`.

- [x] Write a failing test: assigned Owner Technical Reviewer raises a comment on a revision present in a received transmittal; record snapshots drawing/revision, reviewer, assigned discipline engineer, and server time; audit/outbox commit.
- [x] Verify RED for the missing route (404).
- [x] Implement schema, scoped source lookup, action guard, transaction, and minimal request/response contract.
- [x] Add denial coverage for an unassigned reviewer and cross-project guessed comment IDs.
- [x] Implement generic inaccessible/validation responses without leaking records.
- [x] Verify focused Design workflow tests and Design contract validation pass.

### Task 2: Consultant response and resolve

**Files:** Modify comment workflow service/repository/controllers/routes/contracts/tests; create response history schema if not included in Task 1.

**Interfaces:** `DesignCommentService::respond(...)` appends a response; `DesignCommentService::resolve(...)` requires an existing response plus a same-project/drawing/discipline correcting revision owned by the assigned engineer. Responses are append-only; current permission is rechecked.

- [x] Test response history append, exact correction linkage, required-response-and-revision resolve gate, and same-scope authorization.
- [x] Verify RED; implement and verify GREEN.
- [x] Test and implement out-of-scope engineer, wrong drawing revision, and stale-version denial.
- [x] Verify focused Design workflow tests and contract validation pass.

### Task 3: Owner close and dispute

**Files:** Modify comment workflow service/repository/controllers/routes/contracts/tests and task evidence.

**Interfaces:** `DesignCommentService::close(...)` permits the assigned Owner reviewer only when state is `resolved`; `dispute(...)` permits that reviewer only with a non-empty explanation and retains the response cycle. Disputed comments may repeat response/resolve/review without a cycle limit.

- [x] Test assigned reviewer close, dispute-with-explanation, repeat response cycle, and denied consultant/unassigned close.
- [x] Verify RED; implement and verify GREEN.
- [x] Verify focused/full API tests, PHPStan, Pint, contract fixtures/validator, and `git diff --check`.
- [x] Record exact evidence and remaining boundaries; task awaits Seaf review.

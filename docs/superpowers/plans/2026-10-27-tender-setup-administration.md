# Tender Catalog and Criteria Administration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let authorized Platform operations maintain work fields and create immutable project/field qualification-criteria versions without receiving Tender workflow powers.

**Architecture:** Reuse the Tender-owned work-field and project-criteria persistence plus IdentityAccess's Platform-scoped grant authorization. Add thin API endpoints, transactional services/repositories, audit/outbox effects required by the existing envelope, and OpenAPI contracts. No dashboard changes in this slice.

**Tech Stack:** Laravel modular monolith, MySQL, Pest/PHPUnit feature tests, OpenAPI 3.1.

**Spec:** `specs/087-tender-setup-administration/spec.md`

## Global Constraints

- MySQL remains authoritative; never use SQLite.
- Require current Platform operations permission on every mutation; do not grant or seed accounts/roles.
- Only the protected Platform admin flow may assign the catalog-only Tender setup permission; the setup API cannot grant it.
- Catalog/criteria authority grants no Tender publish, evaluate, award, or bid-opening authority.
- Criteria content is supplied by the authorized operator; invent no fields, values, scores, threshold, or default rubric.
- Preserve exact Project + Work Field binding, current publication/evaluation fail-closed checks, idempotency, audit, and outbox behavior.
- Work remains local; do not push, merge, deploy, activate providers, or mark stories/gates Done.

## Review Focus

- Stale or missing Platform grant: mutation must deny before writes.
- Criteria ID with another Project or Work Field: creation/activation must not rebind it silently.
- Criteria version already used by a Tender: it must remain unchanged and queryable.
- Catalog field referenced by a package/criteria: retire/deactivate without deleting history or breaking reads.
- Platform catalog operator calling a Tender lifecycle command: deny by the existing action-specific authorization.

---

### Task 1: Define exact management contract and role permission

**Files:** Tender API routes/controller/policy/service/repository; IdentityAccess published authorization interface only if required; Tender feature tests; Tender OpenAPI; this spec.

**Interfaces:** Reuse existing work-field and criteria entities. If the current Platform authorization contract lacks a catalog-only permission, define one narrowly scoped permission and require a current Platform-scope grant; do not add a broad platform bypass.

- [ ] Write MySQL feature tests for allowed Platform operator, absent/revoked grant, wrong scope, and denied Tender lifecycle actions.
- [ ] Run the new focused tests and confirm expected authorization/route failure before implementation.
- [ ] Implement thin routes/controllers and service-owned transactions; preserve module boundaries and write audit/outbox in the same transaction where required.
- [ ] Run focused tests and OpenAPI parity tests.

### Task 2: Work-field catalog mutations

**Files:** Existing Tender work-field controller/service/repository/migration only if current schema requires a forward-compatible change; Tender tests and OpenAPI.

- [ ] Test create, update and safe retirement; assert referenced/used catalog rows are retained and active-list behavior is correct.
- [ ] Implement only schema-supported catalog values supplied by the operator; never seed placeholder fields.
- [ ] Run focused MySQL and OpenAPI checks.

### Task 3: Immutable criteria versions per Project + Work Field

**Files:** Existing Tender criteria service/repository and related API/OpenAPI/tests.

- [ ] Test criteria creation from supplied content, exact Project + Work Field binding, version increment/immutability, explicit active-version selection, and denials for cross-project/field rebinding.
- [ ] Implement immutable version creation; preserve prior versions used by existing packages/evaluations. Do not calculate Pass/Fail from an unstated threshold.
- [ ] Run focused MySQL regression tests for publication/evaluator exact-field gates.

### Task 4: Integrated verification

- [ ] Run focused Tender feature tests against a disposable isolated MySQL schema.
- [ ] Run Pint, targeted PHPStan, focused OpenAPI contract tests, Redocly lint and `git diff --check`.
- [ ] Record exact commands/results, remaining inputs, and keep end-review acceptance unchecked.

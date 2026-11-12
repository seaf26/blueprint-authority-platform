# Task 025 — Design drawing register runtime

**Status:** active local implementation; owner review pending.

## Goal and authority

Implement the approved BA-D02 drawing-registration action in the Design module, using `specs/005-design-contracts`, `contracts/schemas/design-contracts.schema.json`, the Design fixture, and the Design phase OpenAPI candidate. Current source revision: `eacc924a9a18b895b1e87480dfb3854ac8e0a690` on `feature/dashboard-login-action-gates`; existing local changes must be preserved.

## Owned files

- `apps/api/app/Modules/Design/**`
- `apps/api/app/Modules/IdentityAccess/Services/CurrentCustomerAuthority.php` for a published current-action check
- API route and migrations
- Focused Design feature tests
- This task's brief and verification
- Narrow Design OpenAPI update for the implemented registration request/response

## Required behavior

- Accept only the five approved discipline codes and required drawing number, title, and type; scale is optional.
- Require an active Identity grant for `design.drawing.register`, matching current project scope, a current Design appointment, and a separate active assignment to that project's discipline.
- Reject duplicate project drawing numbers and identify the existing drawing; database uniqueness handles concurrent registrations.
- Save a new drawing as `draft` with server ID/time/version. Commit the drawing, audit record, and typed outbox event in one transaction.
- Unknown/revoked grant or appointment denies; a valid project role without a matching discipline assignment denies.

## Deliberate limits

- No assignment-management route: BA-D01 setup/delegation is a separate dependency; absent assignment data denies by default.
- Prefix warning now uses a nullable project-specific preference. The setting is configurable by the current Consultant Project Director Design configuration authority, versioned and audited; a mismatch is advisory and never blocks registration. Empty/unset remains the default.
- No revision upload or file bytes: source storage/provider and authoritative checksums remain unconfigured. Task 024 supplies only internal exact-version lookup.
- No Web UI yet; HTTP runtime and contract first.

## Checks

TDD API feature tests, full Laravel suite, Pint, PHPStan, design OpenAPI lint/operation check, and `git diff --check`. MySQL integration only if a disposable MySQL service is available.

## Next dependency

Implement BA-D01 discipline/assignment setup under its reviewed delegation authority, then Design revision upload using Controlled Evidence ingestion. Do not expose signing, freeze, or tender transitions until they have persisted source records and the required guards.

## Current write-authorization checkpoint — 2026-11-07

The registered D-02 lifecycle now has a narrow current-policy checkpoint documented in [spec 166](../166-d02-current-design-write-authorization/spec.md). Registration, reservation, and exact-evidence attachment re-resolve the authenticated customer account, current scoped grant/appointment policy, and active discipline assignment at the beginning of their write transaction, before idempotency receipt reads or any domain write. This closes the gap between the existing initial precheck and transactional persistence without changing the public route, wire shape, registration fields, revision/evidence semantics, audit/outbox shape, or role policy.

Regression source covers grant revocation after the initial check and before each transactional write. Per the current batch instruction it has not been run; D-02 remains open pending bulk MySQL/API/Web verification and Owner review. The unselected project drawing-number prefix warning remains outside this checkpoint.

## Project prefix preference checkpoint — 2026-11-10

Added project-scoped nullable drawing-prefix settings with settings/business versions, command-id replay protection, current Director Design authority, audit, and transactional outbox. No project prefix is assumed. Setting or clearing the preference changes only the registration form's bilingual mismatch warning; it does not reject or rewrite a drawing number. OpenAPI, aggregate OpenAPI, route inventory, Design event schema, BFF parsing, and regression sources were updated. No tests, static checks, validators, migrations, builds, or browser walkthroughs were run; D-02 remains open pending the coordinated bulk pass and review.

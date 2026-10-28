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
- No prefix-warning configuration: the project number-prefix namespace is not represented in current runtime settings. This slice cannot claim BA-D02 AC3.
- No revision upload or file bytes: source storage/provider and authoritative checksums remain unconfigured. Task 024 supplies only internal exact-version lookup.
- No Web UI yet; HTTP runtime and contract first.

## Checks

TDD API feature tests, full Laravel suite, Pint, PHPStan, design OpenAPI lint/operation check, and `git diff --check`. MySQL integration only if a disposable MySQL service is available.

## Next dependency

Implement BA-D01 discipline/assignment setup under its reviewed delegation authority, then Design revision upload using Controlled Evidence ingestion. Do not expose signing, freeze, or tender transitions until they have persisted source records and the required guards.

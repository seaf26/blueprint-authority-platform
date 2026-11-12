# PL-02 — company, appointment, scoped-grant and revocation runtime

## Checkpoint

- **Task:** PL-02; implementation checkpoint, not task acceptance.
- **Current revision:** `5470a1d` on `feature/blueprint-completion`.
- **Required contracts:** `identity.schema.json`, `project.schema.json`, `scope-grant.schema.json`, `scope-grant-v3.schema.json`, `access-delegation.yaml`, and the published Design/Contracts appointment reader interfaces.
- **Current ownership:** Identity Access owns account/grant policy, grant persistence, history, audit/outbox, and permitted-project cache rechecks. Design and Contracts own their respective appointment source records. This task must not write foreign appointment tables or change authentication/session assumptions.

## Acceptance behavior

1. A `User` resolves to exactly one active `CustomerAccount` with one active home company; inactive accounts or companies fail closed.
2. A current grant is bound to that account's home company and one exact company, project, tender, or contract scope. Scope, permission, role, effective interval, context/restrictions, and record state are all rechecked at authorization time.
3. Design authority requires the exact current Design appointment and role; Execution authority requires the exact current active Contract/Execution appointment. Neither appointment type substitutes for the other.
4. Grant issue, narrowing, and revocation require a current independent Owner administrator and exact delegation tuple. Issuance additionally requires the target's current eligibility; revocation deliberately rechecks actor authority but does not require target eligibility or consent.
5. Mutation history, Identity audit, shared audit event, and outbox commit atomically. A revoked or expired grant is ineffective immediately, including against a previously cached permitted-project list. Platform Operator identity never inherits a business-company grant.

## Current implementation and demonstrated gap

Current sources already satisfy the domain runtime:

- `CurrentCustomerAuthority`, `ScopedAccessPolicy`, and `ScopedGrantScope` establish active home-company, exact scope, appointment, role, restriction, and revocation checks.
- `EloquentDesignAppointmentLookup` and `EloquentExecutionAppointmentLookup` supply separate, half-open current appointment checks from Design and Contracts.
- `EloquentScopedGrantMutationAuthorizer` and `ScopedAccessGrantService` enforce the owner/delegation tuple, target eligibility, grant versioning, atomic history/audit/outbox, narrowing, revocation, and permitted-project cache invalidation.
- `ListPermittedProjects` rereads current grants and rechecks cached Design entries against their current appointment. Existing synthetic feature sources cover company isolation, exact scope, Design/Execution separation, revoked grant concealment, cache freshness, and Platform Operator non-inheritance.

The standalone proposal in `contracts/openapi/access-delegation.yaml` still records future invitation, nomination, and broad grant-command shapes, but these paths are excluded from the active `contracts/openapi/v1.yaml` aggregate because matching runtime routes and required identity/permission-selection decisions are not implemented. Do not treat them as callable APIs. A route/OpenAPI regression source now asserts that the active aggregate excludes those paths and includes the implemented narrow/revoke operations. Do not accept arbitrary caller-selected issue permissions or infer broad restrictions. The active safe subset is narrowing and revocation of an existing grant: both resolve the current authenticated account, require an expected record version, preserve stored role/scope/context/restrictions, and invoke the existing exact Owner-delegation authorizer. Narrowing can only remove permissions or reduce the effective interval; revocation removes the grant. See [spec 223](../../specs/223-scoped-grant-narrow-revoke-transport/spec.md). Issuance remains unavailable pending a server-owned policy that selects the complete grant tuple.

## Dependencies and synthetic data

- **Identity sources:** `Company`, `CustomerAccount`, `CustomerAccountLoginIdentity`, `ScopedAccessGrant`, owner-administrator appointments, owner delegations, and append-only grant history/audit/outbox records.
- **Appointment sources:** `design_appointments` through the Design reader and `execution_appointments` plus an active exact Contract through the Contracts reader.
- **Synthetic coverage/preview:** `ScopedAccessTest`, `ScopedGrantMutationAuthorizationTest`, and `PermittedProjectListTest` create isolated Company, account/login identity, project, appointment, grant, delegation, and relationship rows. Local dashboard preview roles remain in the existing preview seeders and role map; no password value belongs in this specification.

## Deferred verification

The owner requested a code-first batch. No test, lint, type check, build, browser walkthrough, contract validation, migration run, commit, push, merge, or deployment is performed in this checkpoint. Bulk verification must cover:

1. one-account/one-company mapping, inactive account/company denial, and Platform Operator isolation;
2. exact company/project/tender/contract scope, context/restriction, record-state, and effective-time denials;
3. Design and Execution appointment separation, appointment expiry/revocation, and cached project-list rechecks;
4. grant issue/narrow/revoke authorization, stale-version denial, append-only history, transaction rollback, and immediate revoked-grant denial;
5. all applicable IdentityAccess/Design/Contracts API checks, OpenAPI/route-inventory validation after any later transport decision, and authenticated local preview review.

## Unresolved decision

The dedicated narrowing/revocation transport is specified in [spec 223](../../specs/223-scoped-grant-narrow-revoke-transport/spec.md) and preserves the stored v2/v3 `context` and `restrictions`. Before exposing grant issuance, define a server-owned permission-to-role and context/restriction selection policy, plus issuance response and retry semantics. Do not accept caller-selected permissions as that policy. Appointment creation, departure, signature authority, Passport/JWT/session changes, and credential issuance remain outside PL-02.

PL-02 remains open pending bulk verification and Owner review. The new narrow/revoke transport does not close account invitation, nomination, appointment, or grant-issuance coverage.

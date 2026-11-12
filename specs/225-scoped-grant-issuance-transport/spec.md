# PL-02 scoped grant issuance transport

## Purpose

Expose the existing transactional `ScopedAccessGrantService::issue` operation as an authenticated API command. The route derives the actor only from the current User-to-CustomerAccount mapping and lets the service recheck that mapping inside the issuance transaction.

## Authorization and invariants

- The actor must have a current Owner-administrator appointment and an active delegation for the exact target company, role, and full scope tuple.
- The active target account and company, supported role/scope pair, company/project ownership, external staff or organisation nomination, Tender participation or Contract relationship, and required Design/Execution appointment are checked by the existing authorizer.
- The delegation owns the permission allowlist. Each requested permission must be a unique string present in that list. A null/empty allowlist authorizes no issuance. Permission choices are not inferred from request roles, browser state, another grant, or client-supplied actor fields.
- Grant, history, identity audit, shared audit/outbox, and projection invalidation use the existing atomic service path. Self-issuance, protected Owner-administrator grants, unknown request/scope fields, and stale transaction-time identity are rejected.
- Target-account and permission directories are not introduced. Unavailable or ineligible target tuples return the generic concealed grant-unavailable response.

## Interface

- `POST /api/v1/access-grants`
- A UUID `Idempotency-Key` identifies the grant record. Reuse cannot create a second grant; it returns a conflict without new history/audit/outbox effects. This first transport slice is conflict-safe but does not replay the original response body.
- The authenticated request supplies target account ID, role, permission IDs, one exact company/project/Tender/Contract scope shape, effective interval, context, restrictions, and reason.
- `IssueScopedGrantRequest` is described in `contracts/openapi/access-delegation.yaml`, referenced by the active aggregate `contracts/openapi/v1.yaml`, and represented in the route inventory.
- The successful response returns the committed grant projection and source version with `private, no-store`.

## Regression source and synthetic data

- Extended `apps/api/tests/Feature/IdentityAccess/ScopedGrantMutationAuthorizationTest.php` with an authenticated issue-route success case, strict unknown/scope-field rejection, and a permission-outside-delegation denial case.
- Existing synthetic Owner administrator, nominated Design account, project, Design appointment, and exact delegation fixture are reused. The successful case verifies the grant/history/audit/outbox chain. No real account or credential is needed.
- The delegation fixture now carries `permission_ids`; the forward migration adds the nullable field. Existing rows with no approved allowlist remain valid for narrowing/revocation but fail closed for new issuance.

## Deferred bulk verification

- Run the focused serial MySQL IdentityAccess grant mutation feature suite, including current-user remapping between preflight and transaction, permission allowlist exclusion, exact scope, self-issue, missing delegation, stale authority, and atomic history/audit/outbox assertions.
- Validate API route inventory, OpenAPI references/schema, PL-01/PL-02 contracts, PHP formatting/static analysis, and full API suite in the coordinated bulk pass.
- PL-02 remains open until its full company, appointment, grant, and revocation journey is verified and independently reviewed.

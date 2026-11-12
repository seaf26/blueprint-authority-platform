# Scoped grant narrowing and revocation transport

## Goal

Expose the existing server-authorized grant narrowing and revocation operations without exposing grant issuance or allowing callers to alter a grant's identity, role, scope, context, or restrictions.

## Routes

- `PATCH /api/v1/access-grants/{grantId}:narrow`
- `POST /api/v1/access-grants/{grantId}:revoke`

Both routes require an authenticated supported customer account. Actor account identity comes from the current User-to-account mapping; the request cannot supply the actor.

## Narrow request and behavior

- Required fields: `expected_record_version`, `permission_ids`, `effective_from`, `effective_until`, and a reason.
- The target, role, scope, Design context, and restrictions come only from the locked existing grant.
- The existing Identity Access service verifies the new permission list is a subset, the new interval is within the prior interval, the version is current, and the exact current Owner administrator/delegation tuple authorizes the change.
- The service atomically writes the grant version, immutable history, Identity audit, shared audit event, and outbox message, then invalidates the target's permitted-project projection.
- Unknown request fields, including replacement scope/context/restrictions, are rejected.

## Revoke request and behavior

- Required fields: `expected_record_version` and a reason.
- Target eligibility or consent is not required; the service still requires current actor authority and an exact delegation for the stored target role and scope.
- Grant status/version, immutable history, both audit records, and outbox update remain atomic; permitted-project projection is invalidated.
- Missing, stale, already-revoked, or non-delegated grants are concealed by the same unavailable response.

## Boundaries

- These endpoints cannot issue or widen a grant, change role/scope/context/restrictions, invite users, or create appointments.
- **Superseded issuance boundary:** scoped grant issuance is now implemented separately in [spec 225](../225-scoped-grant-issuance-transport/spec.md). The issuance path does not use caller-provided action lists as policy; it requires the current exact Owner-administrator delegation and treats that delegation's permission allowlist as authoritative. This spec still covers narrowing and revocation only.
- The commands use expected-version concurrency rather than an idempotency key; a retry after a committed change receives an unavailable response and creates no duplicate history/audit/outbox effects.

## Regression sources and verification state

`ScopedGrantMutationAuthorizationTest` now includes HTTP-level narrowing and revocation cases, verifies unknown replacement-scope fields are rejected, verifies revocation still works when the target account is inactive, and verifies unauthenticated requests cannot mutate or create audit/history/outbox records. Both mutation routes simulate an account-identity mapping change after request authentication and require concealed denial with the transaction rolled back, leaving the original mapping and grant history intact. The OpenAPI operations document their 401 response. No API tests, contract validators, route inventory checks, static analysis, or browser checks have been run; include them in the coordinated bulk verification. PL-02 remains open.

# Tender catalog and criteria administration

## Goal

Allow a protected Platform operational authority to maintain the platform work-field catalog and create immutable qualification-criteria versions assigned to an exact Project + Work Field.

## Confirmed authority and boundaries

- Owner decision (2026-10-27): Platform operational authority may manage only the catalog and criteria configuration.
- Owner decision (2026-10-27): only the protected Platform admin flow may assign the catalog-only management permission. The Tender setup API cannot grant this permission to its caller or another account.
- This authority does not grant Tender creation or publication, bidder qualification/evaluation, award, or bid-opening actions.
- Reuse the existing scoped Identity and Access authorization contract. Fail closed if no exact Platform operational permission is available; do not grant or seed roles/accounts.
- Work-field catalog items and criteria configuration are durable references. Do not hard-delete referenced records or rewrite a published/used criteria version.
- Criteria vary by Project and Work Field. Accept only criteria supplied by the authorized operator. Do not seed placeholder fields/rubrics or invent score maximums/pass thresholds.
- Existing Tender package publication/evaluation continues to require an active work-field and an active criteria assignment for that exact Project + Work Field.

## Acceptance

1. Authorized Platform operations can create/update/retire work-field catalog entries using supported existing schema semantics.
2. Authorized Platform operations can create a new immutable criteria version for an exact Project + Work Field using the existing criteria schema; current active criteria selection is explicit and auditable.
3. Unauthorized, expired, wrong-scope, or separated-duty actors are denied and write nothing.
4. Catalog/criteria authority cannot publish a Tender, evaluate a bidder, award, or open bids.
5. Existing Tender publication and evaluation continue to fail closed when the work-field/criteria assignment is absent, inactive, or mismatched.
6. MySQL is authoritative; state change, audit, and transactional outbox effects commit together where the existing event contract requires them.
7. API and OpenAPI contract tests match. No Dashboard interface is included in this slice.

## Not in scope / unresolved inputs

- Actual field catalog values and project-specific criteria content.
- Any numeric threshold or automatic Pass/Fail calculation.
- Tender lifecycle powers or dashboard UI.
- Provider, commercial, signature, payment, or legal effects.

## Evidence required

Focused isolated-MySQL feature tests for allowed/denied scope, immutable versioning, exact Project + Work Field binding, lifecycle-action denial, and regression against publication/evaluation gates; Pint; PHPStan; OpenAPI lint and focused contract tests; `git diff --check`.

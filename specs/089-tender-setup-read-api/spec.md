# Tender setup administration read API

## Goal

Provide a protected, exact read view for the already implemented Tender work-field and project criteria administration commands, so an authorized Platform operator can inspect current and retired catalog entries, all criteria versions, and the exact active criteria version before the dashboard is built.

## Confirmed authority and boundaries

- The owner confirmed that only the protected Platform admin flow may assign catalog-only Tender setup permission. This read API uses the same existing active Platform-company `platform-tender-operations` / `tender.setup.manage` grant as the mutations; it never issues, changes, extends, or delegates grants.
- The Tender setup permission grants no package publication, bidder qualification/evaluation, award, or bid-opening action.
- MySQL remains authoritative. Reads are live and uncached; no Redis projection is introduced.
- Expose only work-field identity, code, label, active state, and criteria version identity/document/current-active relationship needed by the setup operator. No private evidence, credentials, storage locators, or unrelated Company data.
- Criteria versions remain immutable and permanently bound to their creation Project + Work Field pair. Do not infer rubric semantics or calculate thresholds.
- Do not create any field/rubric values, platform administrator grants, test accounts, provider setup, or deployment configuration.

## Acceptance

1. A current exact Tender setup grant can read the complete work-field catalog, including inactive referenced fields needed for administration.
2. The same authority can read immutable criteria versions and the selected active version for one exact Project + Work Field pair.
3. Missing, expired, revoked, wrong-company, wrong-role, wrong-permission, or wrong-scope grants fail closed and disclose no records.
4. Reading a criteria version for another Project + Work Field pair is denied or absent; a valid version is never presented as belonging to a different pair.
5. The response schemas and OpenAPI descriptions match implementation.
6. Focused isolated-MySQL tests, relevant Tender regressions, PHPStan, Pint, contract tests/OpenAPI lint, and `git diff --check` pass.
7. Story, gate, dashboard readiness, and owner acceptance remain open.

## Evidence required

Fresh isolated-MySQL authorization and exact-pair tests, Tender setup and publication/evaluation regressions, scoped static checks, OpenAPI validation, and exact diff review.

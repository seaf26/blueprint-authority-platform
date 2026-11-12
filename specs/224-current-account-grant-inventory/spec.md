# Current account access-grant inventory

## Task brief

- **Task alignment:** PL-02 / W-05 account settings; a prerequisite read surface for later grant narrowing and revocation UI.
- **Starting branch/revision:** `feature/blueprint-completion` at the current dirty implementation checkout; preserve all unrelated work.
- **Data source:** the authenticated User-to-customer-account mapping and `scoped_access_grants` rows returned by the Identity Access repository for that exact account.
- **Dependency:** no target account selector, company selector, permission catalogue, invitation, nomination, appointment, or grant-issuance policy is introduced.

## Acceptance

1. An authenticated customer sees only its own grant records whose status is active and effective interval contains server time.
2. The projection includes exact role, permission IDs, scope IDs, context/restrictions, expiry, and record version; it omits grantor/account identity and all other accounts' records.
   - The web adapter accepts only a scope tuple whose non-null IDs match its declared scope kind, rejects duplicate permission identifiers, and rejects an empty or reversed effective interval rather than normalizing malformed source data.
3. Unauthenticated and unsupported principals receive a no-store denial. Successful responses are `private, no-store`.
4. English/Arabic account settings render the projection with natural-direction IDs, permission identifiers, scope labels, expiry dates, and loading/unavailable/empty states.
5. The page explains that a time-effective grant record does not itself guarantee access; workflow authorization continues to recheck current permissions, appointments, scope, and record state.
6. This read-only inventory does not widen PL-02 mutation capabilities or resolve the separate grant-issuance policy.

## Regression sources and deferred verification

- API: `apps/api/tests/Feature/IdentityAccess/PassportAuthenticationTest.php` covers authenticated vs unsupported principals, current vs expired rows, exact projection, source metadata, and private no-store response.
- Web parser: `apps/web/scripts/dashboard-data.test.mjs` covers all four valid scope kinds, rejects IDs that conflict with a scope kind, duplicate/empty permissions, empty or reversed intervals, and extra fields.
- Account UI: `apps/web/scripts/account-settings.test.mjs` covers the bilingual section and policy caveat.
- Contract and route sources: `contracts/openapi/v1.yaml`, `contracts/fixtures/api-route-inventory.fixture.json`, and the synthetic case in `contracts/fixtures/identity-project-api.fixture.json` validated against the source grant fixture.
- Run these only in the coordinated bulk verification with the MySQL/API suite, route/OpenAPI validators, web tests, and bilingual account walkthrough.

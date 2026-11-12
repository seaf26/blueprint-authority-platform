# PL-03 managed-grant list current login identity

## Scope

`ReadManageableScopedAccessGrants::execute` must re-resolve the authenticated User's active CustomerAccount mapping inside its transaction before querying any manageable grant candidates. The account ID and company must match the preflight identity. Missing, inactive, or remapped identity returns the existing generic `GRANTS_UNAVAILABLE` response without listing grant data.

This is read-only authorization hardening; it does not change grant lifecycle, delegation policy, response schema, or audit behavior.

## Acceptance

1. The current identity check happens inside the transaction before any candidate grant lookup.
2. Missing or remapped identity returns the existing generic unavailable response and reveals no managed grant rows.
3. Current delegation filtering and minimal-record projection remain unchanged for a stable identity.

## Regression and verification

`ScopedGrantMutationAuthorizationTest` covers both deletion and remapping of the login identity at the transaction-time identity query. Each case uses a synthetic managed grant and asserts generic 403 denial, no grant projection, and no mutation to the grant. Run both in the coordinated API/MySQL authorization pass; PL-03 remains open pending full verification and independent review.

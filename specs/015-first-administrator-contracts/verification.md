# Verification — first-administrator permission profiles

## Revision and scope

- Accepted base: `f3028b1dfec4d612478664c907c5ef636fd310e6`.
- Branch: `feature/pl-01-first-administrator-contracts`.
- This is an additive synthetic contract: no database, runtime API activation,
  JWT/session implementation, provider, payment, or account action is claimed.

## Source traceability

The profile binding and capability boundaries implement the approved PL-01
brief, BA-C01 AC1–4, BA-C02 AC1–7, BA-C03 AC4–6, BA-C04 AC1–3 and DEC-24,
with the recorded access, company-verification, role-delegation and scoped
permission sources. In particular, the evaluator keeps the earlier
`company-verification-recovery/v1` bootstrap invitation-only and puts the full
profile in its own `first-administrator/v1` flow.

## Focused red/green evidence

1. `node --test contracts/scripts/validate-first-administrator.test.mjs` first
   failed with `ERR_MODULE_NOT_FOUND` for the absent evaluator. This was the
   intended red state.
2. After implementation, the same command passed **5/5** tests: exact binding
   and replay; substituted/current-fact denials; six capability decisions;
   no scope splicing, protected-change and final-admin safeguards; fixture
   coherence.
3. `node contracts/scripts/validate-first-administrator.mjs` passed.

## Required aggregate checks

| Command | Result |
| --- | --- |
| `node contracts/scripts/validate-contracts.mjs` | Passed all registered contract validators. |
| `node --test contracts/scripts/validate-contracts.test.mjs` | Passed **275/275** tests, 0 failures. |
| `node contracts/scripts/validate-phase-integration.mjs` | Passed aggregate OpenAPI and phase-integration gate. |
| `npm run lint:openapi --prefix contracts` | Passed **9** public documents. |
| `git diff --check` | Passed; no whitespace errors. |

OpenAPI lint retains one existing warning on the public health operation's
missing 4XX response. The installed runtime is Node `20.20.2`, so Redocly also
prints its Node 20 deprecation/update notices; the repository declares Node 22+
and this worker did not change dependencies or runtime tooling.

## Compatibility manifest

Compared byte-for-byte against accepted base `f3028b1` after implementation:

| Accepted immutable artifact | SHA-256 |
| --- | --- |
| `contracts/schemas/company-verification-recovery.schema.json` | `c5a3582fbd979c1869e2746e337b18a44e279039096f82f060fdf832ecbcc717` |
| `contracts/schemas/company-verification-recovery-fixture.schema.json` | `ef570be7c319e8fb92f7ce393ccf06e1ddf8149cdf8f0ee91ae5f8c7b62911e4` |
| `contracts/fixtures/company-verification-recovery.fixture.json` | `62417bd0d97edc84235ef93fd255b4c084dd7c88c40d04f1d9b7be15e20541f5` |
| `contracts/openapi/company-verification-recovery.yaml` | `d031e7c513e00dfb49694d2e489b1cdf7cc0c79804d162f5e367a4a46c42613c` |
| `contracts/schemas/access-delegation.schema.json` | `b826d83be5e7195753464ce8fa347174b41e8deeeac1a1bea13d3492e048fc8d` |
| `contracts/schemas/access-delegation-fixture.schema.json` | `227d95c1752186c7fb140b4ab0a31f958ef828d4792652e000688d7bf2f20694` |
| `contracts/fixtures/access-delegation.fixture.json` | `3c7f2f57256fdac7eec007f09bbd77629a35fd3bf6ae43ceb82d6d6afb264877` |
| `contracts/openapi/access-delegation.yaml` | `04bf5ce3d6279af0377e5ccb0e935259e52db551a45d1a3b50dfc366cf8cbc03` |

Each current checksum matched the base checksum. No accepted company-case or
access-delegation schema, fixture, or standalone public document changed.

## Remaining gaps

Subscription-expiry entitlements, live authentication/session facts, detailed
protected-change operations and unapproved appointment/departure/reassignment
remain unresolved as directed. Hosted CI, independent verification and Seaf
review are later gates; this record does not mark PL-01 accepted.

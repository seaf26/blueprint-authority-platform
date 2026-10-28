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

## Independent verification and corrections — 2026-10-24

The verifier started from clean candidate `9445f560fe5f7985948acbe59a41d93b69767a15` on
`feature/pl-01-first-administrator-contracts` and compared it with accepted base
`f3028b1dfec4d612478664c907c5ef636fd310e6`. The approved PL-01 task and
the company-evidence (§§2–5), delegation-matrix (§§2, 4–5), first-account and
scoped-permission sources were checked before changing the additive slice.
The implementation's earlier 5/5 focused result above is its original
checkpoint; the independent focused and aggregate counts below supersede it.

### Confirmed findings fixed in the additive slice

- Activation ignored requester independence, company/case-scoped authority,
  verified company identity, duplicate/wildcard/unknown scopes, and material
  evidence changes. The case and schema now bind the full profile, named
  requester/recipient, evidence reference/version/checksum and exact authority
  through review, approval and acceptance. Tests use same-human alternate
  accounts and profile/company/role substitutions.
- The old commit helper accepted a precomputed effect after state changed, and
  an activated account could gain rights by editing the profile registry.
  The pure commit now rederives and compares its whole effect against current
  facts; the account keeps an exact activated profile snapshot, which the
  capability decision checks against the receipt and current record.
- Retry matching previously included a newly generated internal command ID.
  Completed retries now require current case/company disclosure authority and
  match the unchanged request intent, return the stored safe body, and make no
  second effect. Changed intent conflicts. The declared outcome-read operation
  has a corresponding synthetic disclosure decision.
- Project-role delegation previously checked only three Owner role strings and
  blocked valid external-company grants. Company, project, tender and contract
  scope entries now feed the accepted access-delegation `deriveCommand`
  predicate. Tests cover company CEO creation, external Design nomination and
  appointment, Contractor tender participation and draft-contract grant,
  incorrect parent/Owner links, entry splicing, stale grant versions,
  revocation/narrowing after target eligibility lapses, and actor expiry.
- Account suspension, organisation registration, billing and protected changes
  lacked target-specific boundaries. Decisions now check own-company targets,
  Owner registration for all three supported organisation types with duplicate
  identity denial, explicitly delegable capabilities, exact independent
  approval and fresh-authentication facts, and a verified replacement fact for
  final-admin removal. Separate business grants are needed for project content;
  a valid grant still loses to a same-human, record-specific approval conflict.
- The fixture validator now detects a committed audit, outbox or receipt that
  differs on profile, delegation limits or protected evidence binding, and it
  accepts the expected post-commit revisions of an executed case.

### Final local gate evidence

Node runtime: `/opt/homebrew/opt/node@22/bin/node` (`v22.23.2`); installed
dependencies were not changed. Red/green regressions were observed before
each corresponding fix. The final focused command
`/opt/homebrew/opt/node@22/bin/node --test contracts/scripts/validate-first-administrator.test.mjs`
passed **27/27**, 0 failures.

| Command | Result |
| --- | --- |
| `/opt/homebrew/opt/node@22/bin/node --test contracts/scripts/validate-contracts.test.mjs` | Passed **297/297**, 0 failures, 0 skips; 94.8 s. |
| `/opt/homebrew/opt/node@22/bin/node contracts/scripts/validate-contracts.mjs` | Passed all registered contract validators. |
| `/opt/homebrew/opt/node@22/bin/node contracts/scripts/validate-phase-integration.mjs` | Passed the aggregate public/internal and phase integration gate. |
| `PATH=/opt/homebrew/opt/node@22/bin:$PATH npm run lint:openapi --prefix contracts` | Passed 9/9 public documents; one existing health-operation 4XX warning. |
| Redocly dereferenced bundle count/identity check with Node 22 | 68 aggregate operations; both first-administrator operations match the standalone document's 2/2 operations. |
| Git blob comparison against accepted base for every prior schema, fixture and standalone OpenAPI file | 54/54 byte-identical; 0 mismatches. The aggregate `openapi/v1.yaml` has only the intended additive path registration. |
| `git diff --check` | Passed, 0 whitespace errors. |

The Redocly CLI printed its available-version notice for 2.70.0; no package
was upgraded. The one lint warning is the unchanged public health operation
without a 4XX response. An auxiliary operation-count command initially used a
duplicate `contracts/` path and failed before the corrected bundle command
reported the counts above; required gates were unaffected.

### Coverage limits and handoff

These are synthetic contracts and supplied-fact decisions. The illustrative
business-grant/record conflict is limited to the approved recommendation duty
rule; it does not implement the full Tender or Design workflow. Company-account
invitations, suspension, billing and protected changes are decisions rather
than running service mutations. Actual JWT/session checks, database locking,
account activation, subscription-expiry administrative entitlement policy,
protected-change protocol details, and departure/reassignment remain future
contracts. Hosted `api`, `contracts` and `web` checks and Seaf's exact-revision
review belong to the publishing/acceptance stage; this verifier did not run or
claim them.

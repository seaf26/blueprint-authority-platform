# Controlled Evidence contracts verification

## Status

Implementation verification completed locally on Node 22.23.2. Owner acceptance remains pending.

## Required checks

Run from `contracts/` with `/opt/homebrew/Cellar/node@22/22.23.2_1/bin/node`:

| Command | Measured result |
| --- | --- |
| `node --test scripts/validate-controlled-evidence.test.mjs` | Pass: 2/2 focused tests. The initial run failed as intended before schema/fixture/validator implementation. |
| `node --test scripts/validate-pl-01-coverage.test.mjs` | Pass: 9/9, including exact-registration allowance, arbitrary edit, altered assertion, and missing allowance checks. |
| `node --test scripts/validate-contracts.test.mjs` | Pass: 350/350. The established 347 now includes two Controlled Evidence tests and one coverage-registration regression. |
| `node scripts/validate-controlled-evidence.mjs` | Pass: Controlled Evidence synthetic contract valid. |
| `node scripts/validate-contracts.mjs` | Pass: aggregate contract validation. |
| `env PATH=/nonexistent GIT_DIR=/nonexistent node scripts/validate-pl-01-coverage.mjs` | Pass: no Git/history dependency. |
| `node scripts/lint-openapi.mjs` | Pass: 9 public documents. The inherited `GET /api/v1/health` missing-4XX warning remains; the installed Redocly CLI also advertises an available update. |
| `git diff --check` | Pass. |

The coverage validator continues to remove only the existing two spec018 and the exact two reviewed spec019 aggregate-test registration lines before verifying the frozen accepted test hash. It does not revise `acceptedRevision`, evidence catalogs, artifact pins, source snapshots, or coverage state.

## Proof limits

Synthetic fixture assertions prove only the stated schema/evaluator invariants. They are not proof of live object storage immutability, cryptographic checksum/upload enforcement, API/session/browser revocation, Autodesk translation/viewer behavior, transactional durability, notification delivery, legal signatures, data retention, or G0/G7 passage. Future revocation cannot erase bytes already delivered. The existing health operation 4XX OpenAPI warning, if still present, must be reported from the measured lint run.

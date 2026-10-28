# PL-05 — Immutable file-revision and exact-version access slice verification

**Status:** local evidence only; PL-05 is not complete. Fresh independent verification and Seaf review remain required.

## Criteria status

| PL-05 done criterion | Evidence in the current workcopy | Status |
| --- | --- | --- |
| Issued record pins an exact FileVersion/object version/checksum | Existing Design attachment/transmittal and Tender publication flows persist full `EvidenceRef` pins; ControlledEvidence metadata returns the exact file/object/checksum tuple. This slice does not modify those issue tables. | Existing local coverage; needs independent end-to-end confirmation. |
| Replacement appends a linked version and does not rewrite earlier issue | `ReplaceScopedEvidenceFileVersion` resolves one exact original and appends a distinct `replacement` record with `replacesFileVersionId`, a new object version/checksum, and correction provenance. The original immutable row remains intact. The replacement command now carries the current contract selector and the repository applies the same-contract-or-unscoped rule. | Implemented locally; focused test evidence below. |
| Earlier issued record remains retrievable | The new use case does not write Design/Tender records and the existing resolver only accepts an exact original version. | Design/Tender issue retrieval needs independent cross-module verification. |
| Short-lived access is scoped at download to current actor/project/contract/exact version | `ExportScopedEvidenceFileVersion` is an internal, no-bytes resolver which rechecks the current Passport actor and live project/company/contract grant before exact-version metadata is returned; its tests cover revoked and expired grants. No download/access-capability API exists and no numeric lifetime is approved. | Partial only: no delivery contract or configured/contract-supplied access expiry capability exists, so this criterion is not complete. |

## Deliberate limits

The existing local adapter remains private and provider-neutral. There is no public route, storage locator, URL, external provider configuration, default TTL, or fallback to latest/current. A future delivery contract must require an explicit expiry value and fail closed when it is absent; this slice intentionally does not invent one.

Replacement has no command idempotency key or replacement-specific uniqueness/lock policy. Repeated or concurrent authorized corrections therefore append distinct immutable replacements; the transaction rechecks live authorization and exact scope, but does not collapse concurrent corrections.

## Commands and results

| Command | Result |
| --- | --- |
| `php artisan test tests/Feature/ControlledEvidence/ReplaceScopedEvidenceFileVersionTest.php tests/Feature/ControlledEvidence/ExportScopedEvidenceFileVersionTest.php tests/Feature/ControlledEvidence/FileVersionMetadataRepositoryTest.php tests/Feature/ControlledEvidence/UploadScopedEvidenceFileVersionTest.php` | Passed: 20 tests, 77 assertions. Replacement coverage includes linked append, exact distinct version/checksum, preserved original row, guessed-source denial, and cross-contract denial with no stored bytes. Export coverage includes same-scope exact resolution, wrong company/project/record/business-version/contract denial without metadata, and revoked/expired current-grant denial. |
| `composer test` | Passed: 179 tests, 1,073 assertions (SQLite-backed). |
| `composer format:check` | Passed after formatting the new service. |
| `composer analyse` | Passed: 0 errors. |
| `node --test scripts/validate-controlled-evidence.test.mjs` | Passed: 8 tests, including immutable identity/provenance, preserved old issued pins, exact authority, distinct access action, and non-disclosure cases. |
| `npm run validate` | Failed on three existing `pl-01-coverage` Tender operation mismatches: `EV-TENDER/BA-T09#1`, `#3`, and `#4`. No PL-05 contract file was changed. |
| `npm run lint:openapi` | Passed for 9 public contract documents with one existing warning on `/api/v1/health` lacking a 4XX response. |
| `docker compose ps`; `docker ps` | No compose file was found from the API directory and Docker was unavailable at the local socket. MySQL/MariaDB trigger/query behavior was not exercised. |
| `git diff --check` | Passed with no output. |

No external provider was configured or contacted. No commit, push, merge, deployment, or production migration occurred.

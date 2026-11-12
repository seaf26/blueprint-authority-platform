# PL-05 — Immutable file-revision and exact-version access slice verification

**Status:** local evidence only. PL-05 remains open pending fresh independent review, the agreed final bulk verification pass, and Seaf review.

## Criteria status

| PL-05 done criterion | Evidence in the current workcopy | Status |
| --- | --- | --- |
| Issued record pins an exact FileVersion/object version/checksum | Existing Design attachment/transmittal and Tender publication flows persist full `EvidenceRef` pins; ControlledEvidence metadata returns the exact file/object/checksum tuple. This slice does not modify those issue tables. | Existing local coverage; needs independent end-to-end confirmation. |
| Replacement appends a linked version and does not rewrite earlier issue | `ReplaceScopedEvidenceFileVersion` resolves one exact original and appends a distinct `replacement` record with `replacesFileVersionId`, a new object version/checksum, and correction provenance. The original immutable row remains intact. The replacement command now carries the current contract selector and the repository applies the same-contract-or-unscoped rule. | Implemented locally; focused test evidence below. |
| Earlier issued record remains retrievable | The new use case does not write Design/Tender records and the existing resolver only accepts an exact original version. | Design/Tender issue retrieval needs independent cross-module verification. |
| Request-bound access is scoped at delivery to the current actor/project/contract/exact version | The approved PL-04 direction is not a short-lived capability. Existing owner-module private streams reauthorize the current actor and owning record before opening one exact FileVersion; Project, Tender, Site, Design, and Contract paths perform exact membership checks and the shared stream primitive records completion only for the full expected byte count without an abort. `ExportScopedEvidenceFileVersion` remains an internal no-bytes resolver whose live grant checks cover revoked and expired grants. | Implemented locally under the approved stream contract; final bulk route verification remains required. |

## Deliberate limits

The existing local adapter remains private and provider-neutral. There is no public route, storage locator, URL, external provider configuration, default TTL, bearer access capability, or fallback to latest/current. The approved authenticated API stream deliberately has no capability lifetime: every request is reauthorized against current authority instead. A future independent capability would require a new owner-approved security contract; it is not a PL-05 dependency for this design.

Replacement commands now use a caller-supplied UUID, an immutable command fingerprint/receipt, a unique receipt key, and exact-current-authorization checks before returning a replay. The feature regression source covers identical retry, changed-fact conflict, denial after grant revocation, and a two-worker concurrent identical request that must leave one FileVersion/receipt and discard the losing staged object. This resolves the earlier source-level idempotency gap. The concurrent case and MySQL-specific receipt behavior still require execution in the coordinated bulk pass; this note is not fresh runtime evidence.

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

## Current checkpoint commands and results

| Command | Result |
| --- | --- |
| `cd apps/api && php artisan test tests/Unit/ControlledEvidence/PrivateEvidenceDeliveryCompletionTest.php tests/Unit/ControlledEvidence/PrivateEvidenceStreamCompletionTest.php` | Passed: 5 tests, 9 assertions. Covers failed, partial, aborted, and exact complete delivery accounting. |
| `cd apps/api && vendor/bin/pint --test` for the PL-05 ControlledEvidence services and focused tests | Passed. |
| `cd apps/api && vendor/bin/phpstan analyse` for the PL-05 ControlledEvidence services and focused tests | Passed: 0 errors. |
| `cd contracts && node --test scripts/validate-controlled-evidence.test.mjs` | Passed: 8 tests. Covers immutable identity/provenance, old issued pins, current authority, distinct actions, and non-disclosure. |
| `cd contracts && npm run lint:openapi && node scripts/validate-api-route-openapi-coverage.mjs` | Passed. The OpenAPI linter retained existing unrelated warnings and the local Node 20 deprecation warning. |
| Earlier focused database-backed PL-05/Project attempt | Blocked before assertions because MySQL at `127.0.0.1:3306` refused the connection (37 setup errors; no assertion failures). The local MySQL service has since been installed and started. |
| `cd apps/api && php artisan test tests/Feature/ControlledEvidence/ExportScopedEvidenceFileVersionTest.php` | Passed against MySQL 8.4 on `127.0.0.1:3306`: 9 tests, 14 assertions. Covers exact scoped version resolution and denial for foreign company/project/record/business version/contract and revoked/expired grants. This is a focused recovery check, not the final bulk pass. |
| `git diff --check -- <PL-05 scope>` | Passed with no output. |

## Current PL-05 delivery assessment

- The PL-04 owner decision supersedes the earlier statement that a delivery contract must supply a capability expiry. The product now has no expiring access capability to configure: authorization is request-bound and current-session/current-grant scoped.
- Route inventory found no missing general delivery API. Adding one in ControlledEvidence would allow a caller to nominate an owning record type and would duplicate the owner-module authorization boundary, contrary to the approved decision.
- Existing exact-file routes already return private, no-store, `nosniff` streams and record a start only after authorization/membership/storage checks. Completion is recorded only after the expected byte count is streamed without a reported aborted connection.
- The unresolved production decision is the repository-wide current-session/authentication design (JWT/session storage, token lifetime, issuer/audience, and refresh behavior remain explicitly unselected). Local Passport-backed tests prove the request-time grant recheck, but cannot prove an as-yet-unselected production session mechanism.

No external provider was configured or contacted. No commit, push, merge, deployment, or production migration occurred. Keep PL-05 open until the agreed bulk verification validates the route matrix and the owner reviews the production session/authentication decision.

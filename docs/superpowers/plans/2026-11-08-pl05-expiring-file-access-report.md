# PL-05 scoped expiring file access checkpoint

- **Task:** PL-05 controlled-evidence scoped expiring access checkpoint.
- **Revision:** `5470a1ddabdfa7f816a6e1d375bc1f9bcc1df6c3` on `feature/blueprint-completion`; pre-existing worktree edits and `tmp/` preserved.
- **Authority:** `specs/055-pl05-immutable-file-revision-access/verification.md`, `specs/116-design-revision-evidence-stream/spec.md` and `plan.md`, and the approved PL-04 stream decision at `specs/019-controlled-evidence-contracts/pl04-delivery-decision.md`.
- **Outcome:** added a focused expiry-time regression only. No production behavior or PL-04 stream contract changed. PL-05 is not complete.

## Accepted contract mapping

| Requirement | Current evidence | Result |
| --- | --- | --- |
| Authorize an exact FileVersion using current actor, company, project, record, and business-version scope | `ExportScopedEvidenceFileVersion` derives the account/company from the authenticated API user and resolves only the supplied exact scope through `findOriginalVersionForExport`. Existing `ExportScopedEvidenceFileVersionTest` cases reject foreign company/project, record, business version, and contract. | Implemented in the internal metadata resolver; covered by existing tests, not run in this checkpoint. |
| Expiry and revocation deny later access | Current action grants are loaded with `effective_from <= now < effective_until` and skip revoked grants. Existing tests cover already-expired and revoked grants. The new test first resolves an exact version under a valid grant, advances to its expiry, then expects resolution to return no metadata. | Regression added; not run. |
| Preserve immutable file/object binding | The repository requires the exact FileVersion ID, original lifecycle, project, scope company/contract, owning record, and business version. Its metadata retains the pinned object-version ID and checksum for internal verification. The PL-04 stream opens that pinned object against its expected checksum. | Exact source binding exists in the inspected path; broader provider/versioning proof remains open. |
| Expose no storage metadata | The PL-04 stream contract returns bytes with private/no-store headers and no storage key, object version, checksum, or provider URL. The scoped export resolver is internal and is not an HTTP delivery endpoint. | No public metadata exposure found in the inspected path. |
| Bound any temporary access by expiry | No temporary bearer/capability or reusable delivery URL exists. The existing exact-file stream reauthorizes each authenticated request; the scoped export service only resolves internal metadata. No export delivery contract or lifetime is approved. | **Open gap:** no separate temporary-access issuance/delivery mechanism with a bounded expiry exists. Do not infer FileVersion evidence-validity dates or grant expiry as a new capability TTL. |

## Change

Added `test_export_authority_expires_after_a_previously_valid_exact_version_read` to `apps/api/tests/Feature/ControlledEvidence/ExportScopedEvidenceFileVersionTest.php`. It proves that a currently valid exact-version authorization is rejected at the grant's `effective_until` boundary. Existing cases already cover revoked grants and grants expired before the first read.

The open capability gap remains contract-dependent: the approved PL-04 direction is a request-bound authenticated stream without signed URLs, and the PL-05 slice says a delivery contract must supply any lifetime explicitly. Independent temporary-capability expiry remains gated on an approved delivery design. This checkpoint does not add a URL, token, TTL default, provider configuration, or new delivery API.

## Paths inspected or changed

- Inspected `apps/api/app/Modules/ControlledEvidence/Services/ExportScopedEvidenceFileVersion.php`.
- Inspected `apps/api/app/Modules/ControlledEvidence/Repositories/Eloquent/EloquentFileVersionRepository.php` and `apps/api/app/Modules/ControlledEvidence/Services/FileVersionMetadata.php`.
- Inspected `apps/api/app/Modules/Foundation/Authorization/CurrentActionAuthority.php` and `apps/api/app/Modules/IdentityAccess/Repositories/Eloquent/EloquentScopedAccessGrantRepository.php`.
- Inspected the already-dirty `apps/api/app/Modules/ControlledEvidence/Services/PreparePrivateEvidenceDelivery.php` and `PrivateEvidenceDelivery.php`; their pre-existing edits were preserved.
- Changed `apps/api/tests/Feature/ControlledEvidence/ExportScopedEvidenceFileVersionTest.php`.
- Added this checkpoint at `docs/superpowers/plans/2026-11-08-pl05-expiring-file-access-report.md`.

## Checks

| Check | Result |
| --- | --- |
| `php -l apps/api/tests/Feature/ControlledEvidence/ExportScopedEvidenceFileVersionTest.php` | Passed: no syntax errors. |
| `git diff --check -- apps/api/tests/Feature/ControlledEvidence/ExportScopedEvidenceFileVersionTest.php` | Passed with no output. |
| Python whitespace/newline check on this report | Passed. |
| Tests, static analysis, formatting, provider/storage integration | Not run as instructed. |

## Remaining limits

- The added regression source is unrun; full test pass and independent review remain deferred.
- No short-lived access capability is issued or delivered. An approved delivery contract must define its bounded lifetime and revocation behavior before that feature can be implemented.
- No real provider was activated or configured, and no public/signed URL was created.
- PL-04's approved stream contract was not altered. PL-05 remains incomplete pending the approved delivery decision, provider/versioning evidence where required, remaining module integration, full verification, and Owner review.

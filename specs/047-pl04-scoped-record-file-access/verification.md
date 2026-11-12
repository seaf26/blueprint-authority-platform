# PL-04 scoped record and file lookup — verification

**Status:** Partial implementation is ready for Seaf's review. PL-04 remains in progress and BA-C03/BA-C07 are not marked complete.

## Exact-file stream implementation checkpoint — 2026-11-10

The previously recorded delivery decision is now implemented as an authenticated exact-file stream, with no bulk export or signed URL. This checkpoint supersedes the earlier statement that an approved HTTP delivery contract was still required; it does not close PL-04.

- Added `GET /api/v1/projects/{projectId}/evidence/{fileVersionId}/content`, requiring the exact owning-record type, ID, business version, and optional contract ID. The existing current `design.evidence.export` grant is rechecked, and guessed/mismatched source tuples are concealed.
- Only original, non-replaced, non-Tender-scoped FileVersions are eligible. The stream is `application/octet-stream`, private/no-store, and `nosniff`; object storage IDs and locations remain internal.
- Added append-only started/completed delivery audit rows. A completion record is appended only after the emitted byte count matches the expected file size and the connection remains open.
- Added the same-origin session BFF route, which validates the source tuple, uses the current session token, and forwards a safe private byte stream.
- Added API and web regression sources for exact bytes and audit completion, Tender-scope concealment, malformed BFF source tuples, and response/header requirements. These sources have **not** been run.
- The migration, API feature source, BFF, and OpenAPI have not been executed or validated in this checkpoint. PL-04 remains partial pending the final bulk pass, independent review, and the wider two-organisation acceptance criteria.

## Export-access checkpoint — 2026-10-26

**Brief:** PL-04 export access only; ownership is the Controlled Evidence export DTO/service/repository seam and its feature test. The controlling contracts are this PL-04 brief and the existing Controlled Evidence export fixture/schema. The current revision is the uncommitted `feature/dashboard-login-action-gates` workcopy. The next dependency is an approved HTTP export request/response and delivery/audit contract.

### Implemented

- Added `ScopedEvidenceExportRequest` and `ExportScopedEvidenceFileVersion`: an internal-only seam that resolves an immutable source only after the current Passport customer has a live `design.evidence.export` grant for the exact project, company, and optional contract scope.
- Added the repository's exact-version query. It requires the requested project, caller company scope (or an explicitly project-wide file), owning record type/id, business version, original lifecycle, and no replacement. Foreign guesses return `null`; neither bytes, a URL, a storage locator, a public route, nor an export response payload were added.
- Added approved-role two-company feature coverage: an `owner-auditor` grant lets Company A resolve its authorized exact version; Company A cannot obtain Company B's guessed file version or a guessed Project B version; mismatched contract, record, and business version, revoked grant, and expired grant also return no metadata.

### Checks

| Check | Result |
|---|---|
| TDD red run: `php artisan test tests/Feature/ControlledEvidence/ExportScopedEvidenceFileVersionTest.php` | Failed as expected: target export service did not exist (5 errors) |
| TDD green / focused export test | Passed: 8 tests, 12 assertions |
| Focused Controlled Evidence + Design features | Passed: 91 tests, 742 assertions |
| Full API suite: `php artisan test` | Passed: 176 tests, 1,056 assertions |
| Full API static analysis: `composer analyse` | Passed: 0 errors |
| Full API style check: `composer format:check` | Passed |
| Controlled Evidence contract test: `node --test scripts/validate-controlled-evidence.test.mjs` | Passed: 8 tests |
| Repository contract validation: `npm run validate` | Blocked: 3 existing `pl-01-coverage` Tender evidence operation mismatches (`EV-TENDER/BA-T09#1`, `#3`, `#4`) |
| `git diff --check` | Passed (no output) |

No Docker/MySQL service was available (`docker compose ps` and `docker ps` returned no running service), so database integration and lock/concurrency behavior remain unverified; the API tests use SQLite.

### Deliberate limit and next dependency

The Controlled Evidence fixture distinguishes export authorization but does **not** define an HTTP route, request payload, response payload, artifact/manifest model, delivery adapter, or audit event for runtime export. Accordingly this change deliberately exposes only the strongest existing internal authorization seam. An approved export API/delivery-and-audit contract is required before a controller, bytes, signed/private delivery, or an external export result can be implemented. PL-04 remains in progress and is not eligible to be marked Done.

## Implemented

- Design drawing lookup now requires both `projectId` and `drawingId` in the repository query. Read, reserve, upload, and attach services no longer fetch a drawing by global ID and compare its project afterward.
- Controlled Evidence upload-receipt replay and FileVersion-by-ID resolution now require one `ScopedFileVersionLookup`: project, uploader account, uploader company, optional company scope, owning record, and exact business version.
- A global command-ID collision check returns only a boolean. A different scope receives a generic denial with no receipt, file ID, or metadata. Same-scope unchanged retries still return the original result; changed same-scope input still conflicts.
- A caller authorized on one project cannot read or reserve a guessed drawing ID belonging to another project. No revision, audit, outbox, or file effect is created.

## Checks

| Check | Result |
|---|---|
| Focused Controlled Evidence and Design tests | Passed: 37 tests, 246 assertions before final refactor; final full suite includes these tests |
| Full API suite | Passed: 149 tests, 758 assertions |
| PHPStan | Passed: 0 errors |
| Pint format check | Passed |
| `git diff --check` | Passed (no output) |

The API tests use SQLite. MySQL behavior was not verified. No migrations changed, and no public contract shape changed in this slice, so no database migration or contract regeneration was required.

## Still required by PL-04

- No notification inbox/read or export endpoints exist yet; they were not invented as part of this slice.
- No file-view/download route was added. The private Autodesk viewer adapter/provider remains unconfigured; there is no public object URL.
- The full PL-04 criterion still requires two-organisation denial coverage across all relevant records, attachments, notifications, and exports. This partial slice does not satisfy or close that task.
- The exact working tree remains local and uncommitted. No push, merge, deployment, or provider activation occurred.

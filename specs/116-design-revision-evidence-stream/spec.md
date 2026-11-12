# PL-05 — Stream an exact Design revision evidence file

## User-visible gap

Design drawing revisions expose the pinned `file_version_id`, but the Design API has no read route for the bytes. That leaves a reviewer able to inspect revision metadata without retrieving the exact immutable source file.

## Sources of truth

- PL-05 Done criterion: issued records pin exact file/object versions and checksums; earlier issue remains retrievable; download access is scoped at request time.
- Existing exact Design revision metadata resolution: `FileVersionRepository::findOriginalDesignRevisionVersion` and `EloquentFileVersionRepository`, which require the exact project, uploader company, `design-drawing-revision` owner record, and business revision.
- Existing Design read authorization: `DesignWorkspaceAccess::visibleDisciplinesForCurrentUser`, using `design.workspace.read`, the Owner company relation, and a current Design appointment for Consultant companies.
- Existing private storage interface: `PrivateEvidenceObjectStore::open(objectVersionId, expectedChecksumSha256)`; bytes stay private and callers receive no storage path or URL.
- Existing revision-list source: `ListDesignDrawingRevisions` and `DesignDrawingRevisionRepository::listForDrawing`.

## Scope

Add `GET /api/v1/projects/{projectId}/design/drawings/{drawingId}/revisions/{revisionId}/evidence` as a read-only authenticated API stream for one exact Design revision. The server resolves the revision from `{projectId, drawingId, revisionId}`, authorizes current access to that revision's discipline, resolves the original Controlled Evidence version against the exact owning record and revision, verifies the stored object against its pinned checksum, and streams the bytes in the current request.

The stream is the short-lived access mechanism: no URL, bearer download token, cacheable response, or reusable capability is issued. Each request rechecks the current Passport actor and Design workspace access. The response uses private no-store headers and a non-executable media type (`application/octet-stream`); it does not expose the object-version ID, checksum, storage path, or raw metadata.

Record a Design-owned audit entry when a stream begins and only record completion when the entire expected byte count is written and the client connection remains open. Do not emit a workflow transition or business event for a read. Failed, missing, stale, foreign, or unauthorized requests disclose no bytes and do not record a completed-delivery audit.

## Explicit non-goals

- No S3/cloud provider, credentials, bucket configuration, signed URL, numeric TTL, retention/deletion policy, preview conversion, or MIME allowlist decision.
- No upload, revision mutation, approval, transmittal, signature, or financial behavior.
- No broad export or multi-file archive.
- No browser preview UI in this slice; UI can consume the authenticated stream in a separately scoped Web task.

## Synthetic data and acceptance identity

- Use the isolated MySQL feature-test database with `RefreshDatabase`, following the fixture helpers in `apps/api/tests/Feature/Design/DesignTransmittalTest.php` and `apps/api/tests/Feature/ControlledEvidence/ExportScopedEvidenceFileVersionTest.php`.
- Create one synthetic Owner company/project, one active mapped Owner account with exact `design.workspace.read` authority for the target discipline, one synthetic Design drawing, two immutable revisions with distinct business versions and FileVersion pins, and private object bytes whose SHA-256 matches each FileVersion metadata row.
- Create a separate synthetic Consultant company/account with a current Design appointment and exact discipline grant for the positive Consultant case. Include a rival company/account, a revoked or expired grant, and a Consultant without a current Design appointment for denied cases.
- API tests use Passport `actingAs` against synthetic user/account rows; no email/password or local preview login is needed. No persistent local database account is created. A browser walkthrough is out of scope here.

## Acceptance criteria

1. An authenticated Owner with current `design.workspace.read` authority to the revision discipline receives the bytes pinned by the requested revision, with `application/octet-stream`, `nosniff`, and private no-store headers.
2. An authenticated Consultant with current `design.workspace.read`, current Design appointment, matching discipline grant, and exact project scope receives the same exact revision bytes.
3. Requesting an earlier revision after a later revision is added returns the earlier revision's original bytes and never falls back to the latest version.
4. Guessed revision IDs, foreign projects/drawings, foreign-company pins, mismatched owner record/business version, missing files, checksum mismatch, expired/revoked authority, and missing Design appointment return a non-disclosing error with no file bytes.
5. A request for a discipline outside the caller's current Design read scope is denied even when another discipline grant exists.
6. A started audit is tied to the exact project, drawing revision, file version, and actor. A completed audit exists only when all expected bytes are streamed successfully; denied or failed delivery never creates a completed audit.
7. No storage path, object version ID, checksum, or reusable URL appears in the response body, headers, or error payload.
8. OpenAPI and route inventory describe only the authenticated exact-revision stream; no bulk export, URL capability, TTL, or business event is added.
9. An unauthenticated request returns 401 without opening the object or recording a delivery audit.

## Dependencies

- PL-01 current Passport identity, scoped grants, and Design appointments.
- PL-04 exact-file scoped access and private stream handling.
- PL-05 immutable Design revision/FileVersion pins and private local object adapter.
- No provider or numeric capability lifetime decision is needed because every request is authenticated and streams directly without issuing a reusable token or URL.

## Intended files

- `apps/api/app/Modules/Design/Repositories/Contracts/DesignDrawingRevisionRepository.php`
- `apps/api/app/Modules/Design/Repositories/Eloquent/EloquentDesignDrawingRevisionRepository.php`
- `apps/api/app/Modules/Design/Services/DownloadDesignDrawingRevisionEvidence.php`
- `apps/api/app/Modules/Design/Http/Controllers/DownloadDesignDrawingRevisionEvidenceController.php`
- `apps/api/routes/api.php`
- `apps/api/tests/Feature/Design/DesignDrawingEvidenceDownloadTest.php`
- `contracts/openapi/phases/design.yaml`
- `contracts/openapi/v1.yaml`
- `contracts/fixtures/api-route-inventory.fixture.json`
- This spec's `plan.md`, `tasks.md`, and later `verification.md`.

## Deferred verification

- Serial MySQL API regressions for Owner and Consultant allowed reads, historical-version selection, exact owner/scope mismatches, appointment and grant denial, checksum failure, and started/completed audit semantics.
- Design OpenAPI and API route-inventory validators.
- Changed-file Pint, PHPStan, full API suite, and `git diff --check` during the agreed bulk verification phase.
- Authenticated browser walkthrough is intentionally deferred because this slice adds no Web UI.

No tests or checks are run during the coding phase. PL-05 remains In Progress until its full Done criteria, provider/versioning evidence where required, remaining module integration, and Owner review are satisfied.

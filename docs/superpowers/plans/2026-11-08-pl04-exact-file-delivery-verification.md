# PL-04 exact-file delivery regression verification

- **Task:** Fresh scoped verification of the exact-file storage-failure regression.
- **Repository:** `/Users/seafgamel/Documents/Construction Project/blueprint-authority-platform-pl14`
- **Branch / revision:** `feature/blueprint-completion` / `5470a1ddabdfa7f816a6e1d375bc1f9bcc1df6c3`.
- **Worktree:** Heavily modified before this verification. Existing changes and `tmp/` were preserved; no cleanup was performed.
- **Outcome:** The missing-source path returns generic unavailable before creating a stream response. Regression assertions were strengthened to check streaming-header absence. PL-04 remains incomplete.

## Exact paths reviewed

- `apps/api/tests/Feature/Projects/ProjectDocumentRegisterTest.php` — only the missing-storage regression hunk was reviewed and adjusted.
- `docs/superpowers/plans/2026-11-08-pl04-exact-file-delivery-report.md` — corrected to state the exact header and body assertions, identify that the regression removes a missing object, and describe incomplete stream handling accurately.
- `apps/api/app/Modules/Projects/Services/DownloadProjectDocumentVersion.php`
- `apps/api/app/Modules/Projects/Http/Controllers/DownloadProjectDocumentVersionController.php`
- `apps/api/app/Modules/Projects/Services/CompleteProjectDocumentContentDelivery.php`
- `apps/api/app/Modules/Projects/Repositories/Eloquent/EloquentProjectDocumentRepository.php`
- `apps/api/app/Modules/ControlledEvidence/Repositories/Eloquent/EloquentFileVersionRepository.php`
- `apps/api/app/Modules/ControlledEvidence/Services/LocalPrivateEvidenceObjectStore.php`
- `apps/api/config/filesystems.php`
- `apps/api/vendor/laravel/framework/src/Illuminate/Filesystem/FilesystemAdapter.php`
- `apps/api/vendor/league/flysystem-local/LocalFilesystemAdapter.php`

## Findings

- The exact-file lookup joins the project document to its business-version row and matches project ID, document ID, business version, and FileVersion ID. The download service also checks the owner company and resolves an original, unreplaced ControlledEvidence version for the same project, company, `project-document` record ID, and business version, including its evidence-reference scope.
- The private object store reads and hashes the object before returning a rewound stream. The configured local disk has `throw => false`, so a Flysystem `UnableToReadFile` becomes a non-resource result; failed reads during hashing and checksum mismatches also return failure from `open`. The download service maps that to `unavailable` before it records a started delivery or returns a delivery stream. The controller maps `unavailable` to generic `503 SOURCE_UNAVAILABLE`, with no download body, filename, or exact-file streaming headers.
- The regression deletes the just-uploaded private object, requests that exact registered FileVersion, checks the generic 503 code, checks absence of `Content-Disposition`, `Content-Length`, `X-Content-Type-Options`, `Cache-Control`, and `Pragma`, checks that the source bytes and storage object ID appear neither in the body nor headers, and verifies zero audit rows. No successful completion audit can exist on this path because no delivery is started and no stream response is returned.
- Unreadable-stream handling was verified by inspection of the same `open` failure path, but the regression induces a missing object only; it does not separately create an unreadable stream fixture.
- Once streaming has begun, the HTTP status cannot be replaced. A false or short `fpassthru` result does not satisfy completion's expected-byte check; an aborted connection is explicitly rejected. These cases do not create a successful completion audit. `Content-Length` communicates the expected body length so the receiver can identify truncation.
- **Fix made:** The regression previously checked only `Content-Disposition` among stream headers and checked the object ID only in the response body. It now asserts absence of every exact-file streaming header and checks the response headers for the storage ID too. The report now states these checks and distinguishes missing-object test coverage from unreadable-stream code inspection.

## Commands and results

- `git rev-parse HEAD` — `5470a1ddabdfa7f816a6e1d375bc1f9bcc1df6c3`.
- `git branch --show-current` — `feature/blueprint-completion`.
- `php -l apps/api/tests/Feature/Projects/ProjectDocumentRegisterTest.php` — passed: no syntax errors.
- `git diff --check -- apps/api/tests/Feature/Projects/ProjectDocumentRegisterTest.php docs/superpowers/plans/2026-11-08-pl04-exact-file-delivery-report.md` — passed with no output.
- Python whitespace/newline check on `docs/superpowers/plans/2026-11-08-pl04-exact-file-delivery-report.md` and `docs/superpowers/plans/2026-11-08-pl04-exact-file-delivery-verification.md` — passed.

## Not run

- Feature or unit tests, including the storage-failure regression.
- Static analysis, formatting, contract checks, broad or bulk verification, hosted checks, and end-to-end transport-failure checks.

PL-04 completion and status were not asserted or changed.

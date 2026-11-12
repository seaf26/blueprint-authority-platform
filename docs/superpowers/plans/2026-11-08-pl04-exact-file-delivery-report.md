# PL-04 exact-file delivery checkpoint

- **Task:** PL-04 controlled exact-file delivery checkpoint.
- **Revision:** `5470a1ddabdfa7f816a6e1d375bc1f9bcc1df6c3` (`feature/blueprint-completion`), with a heavily modified pre-existing worktree. Existing edits and `tmp/` were preserved.
- **Approved delivery decision:** one authenticated request streams one exact FileVersion after current owning-workflow authorization; no bulk export or signed URL.
- **Outcome:** coverage-only. No production behavior changed.

## Paths inspected

- `apps/api/app/Modules/Projects/Services/DownloadProjectDocumentVersion.php`
- `apps/api/app/Modules/Projects/Services/CompleteProjectDocumentContentDelivery.php`
- `apps/api/app/Modules/Projects/Http/Controllers/DownloadProjectDocumentVersionController.php`
- `apps/api/app/Modules/Projects/Repositories/Contracts/ProjectDocumentContentDeliveryRepository.php`
- `apps/api/app/Modules/Projects/Repositories/Eloquent/EloquentProjectDocumentContentDeliveryRepository.php`
- `apps/api/app/Modules/Projects/Repositories/Contracts/ProjectDocumentRepository.php`
- `apps/api/app/Modules/Projects/Repositories/Eloquent/EloquentProjectDocumentRepository.php`
- `apps/api/app/Modules/Projects/DTOs/ProjectDocumentContentDelivery.php`
- `apps/api/app/Modules/ControlledEvidence/Services/LocalPrivateEvidenceObjectStore.php`
- `apps/api/app/Modules/ControlledEvidence/Services/PrivateEvidenceStreamCompletion.php`
- `apps/api/tests/Feature/Projects/ProjectDocumentRegisterTest.php`
- `apps/api/tests/Unit/Projects/CompleteProjectDocumentContentDeliveryTest.php`
- `specs/019-controlled-evidence-contracts/pl04-delivery-decision.md`
- `specs/047-pl04-scoped-record-file-access/spec.md`

## Findings

- The Project Document download command derives the account from the authenticated user, checks that it is the project's owner company, and requires the current project-scoped `tender.publish` grant with the `owner-procurement-manager` role.
- The owning repository resolves only the requested project, document, business version, and FileVersion tuple. ControlledEvidence then confirms the immutable original FileVersion and matching project/company/record/version metadata. The caller cannot select a record type or storage locator.
- Private storage validates the expected checksum before returning a rewound stream. An unavailable, unreadable, or checksum-mismatched source returns the generic `503 SOURCE_UNAVAILABLE` path before the stream response and before a started audit is inserted.
- A successful response streams only that opened object, uses an octet-stream content type, a sanitized filename, `nosniff`, and private no-store cache headers. Storage identifiers, checksums, and provider URLs are not response fields.
- Delivery start is recorded after authorization, immutable membership validation, and storage open. Completion is recorded only when the sent byte count equals the expected size and the connection was not aborted. The existing unit test covers false/short/aborted completion outcomes.
- Mid-stream I/O failure occurs after the streaming response has begun, so the server cannot replace the already-started HTTP status. A false or short `fpassthru` result, or an aborted connection, does not create a completion audit; `Content-Length` allows a client to recognize a truncated body. End-to-end transport failure behavior remains for bulk verification.

## Change and coverage

- Added a regression in `apps/api/tests/Feature/Projects/ProjectDocumentRegisterTest.php` that removes the uploaded object before requesting its exact registered version. It asserts generic `503` handling, absence of all exact-file streaming headers (`Content-Disposition`, `Content-Length`, `X-Content-Type-Options`, `Cache-Control`, and `Pragma`), no body bytes or object ID in the body or headers, and zero delivery audit rows. The regression exercises a missing object; unreadable streams are handled by the same pre-stream `open` failure path but are not separately induced by this test.
- Existing feature coverage in the same file covers exact project/document/business-version/FileVersion association, guessed cross-company IDs, current grant revocation, and successful exact-byte delivery with expected headers and start/completion audits.
- Existing unit coverage in `apps/api/tests/Unit/Projects/CompleteProjectDocumentContentDeliveryTest.php` checks that failed, short, or aborted streams are not recorded complete.

## Checks

- `php -l apps/api/tests/Feature/Projects/ProjectDocumentRegisterTest.php` — passed: no syntax errors.
- `git diff --check -- apps/api/tests/Feature/Projects/ProjectDocumentRegisterTest.php` — passed.
- Python whitespace/newline check on `docs/superpowers/plans/2026-11-08-pl04-exact-file-delivery-report.md` — passed.
- Tests, static analysis, formatting, contracts, and bulk verification — not run, as directed.

## Remaining limits

This is one Project Document path and regression only. It does not verify every module-owned file route, notifications, approved export behavior, hosted delivery, or all PL-04 acceptance evidence. PL-04 remains incomplete and its status was not changed.

# PL-04 scoped record and file lookup plan

> Partial implementation plan for the extant Design and Controlled Evidence runtime. PL-04 remains open until notification/export reads and all two-organisation criteria are implemented and verified.

## Task 1 — prove the current gap (TDD)

- [x] Add a project-scoped drawing lookup test for a foreign drawing ID under the caller's authorized project.
- [x] Add repository tests showing upload receipt replay and FileVersion resolution cannot return another actor/company/project's metadata.
- [x] Run the focused tests and confirm the security assertions fail before implementation.

## Task 2 — scope repository boundaries

- [x] Replace `DesignDrawingRepository::findById` with `findForProject(projectId, drawingId)` and update all Design services to pass the route project.
- [x] Extend `FileVersionRepository` upload-receipt lookup with project/uploader actor/company scope.
- [x] Replace generic FileVersion-by-ID lookup in upload replay with a query constrained by the same scope and the referenced receipt.
- [x] Treat a global idempotency-key collision as a generic conflict without exposing receipt/file metadata.

## Task 3 — verify

- [x] Keep valid same-scope upload retries byte-for-byte idempotent.
- [x] Run focused and complete API suites, PHPStan, Pint, relevant contract checks, and `git diff --check`.
- [x] Record unresolved PL-04 notification/export/provider coverage and leave the task in progress for Seaf's review.

## Still open in full PL-04

- Notification inbox/read APIs and exports have no runtime endpoints or approved read contracts in this worktree.
- Private viewing/derivative delivery still needs the approved Autodesk adapter; this slice adds no download URL or viewer route.
- Full two-contractor coverage across every phase attachment and future exports remains required before PL-04 is eligible for review as a complete task.

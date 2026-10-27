# Task 038 — Read scoped Design revision history

- **Work type:** API working feature, proposed endpoint shape awaiting owner review.
- **Task:** Let an authorized project participant read the revision identities for one Design drawing, including reservations that still await evidence, and show that history in the dashboard.
- **Why now:** Revision creation and exact Evidence binding exist locally, but the dashboard and other clients cannot read back the resulting revision state.
- **Access:** Recheck current `design.workspace.read` permission and Design appointment for the drawing's discipline on every request. Return the same 404 for inaccessible projects, drawings, and disciplines.
- **Returned data:** Drawing ID, project ID, revision ID/code, state (`awaiting_evidence` or current revision status), record/business version, and reservation/record time. For attached revisions, return the immutable FileVersion ID. Do not return provider locator, checksum, or full EvidenceRef.
- **Ownership:** Design owns reservations and revision metadata; Controlled Evidence remains the source for immutable file metadata and bytes. The list is a read projection from the two Design tables; MySQL remains authoritative. Next.js loads it through the server-side session and drops unapproved fields.
- **Candidate route:** `GET /api/v1/projects/{projectId}/design/drawings/{drawingId}/revisions`. Shape is proposed until owner review; it does not implement the broader OpenAPI drawing read's review, comments, transmittal, or viewer states.
- **Limits:** No workflow transition, file access, upload, Autodesk, approval, sign-off, or freeze. This operation reads state only. The dashboard displays the immutable version ID but cannot open or download the file.
- **Evidence required:** Feature tests for pending/attached revisions and denied scope, API/OpenAPI validation, full API tests, Pint, PHPStan, and `git diff --check`. SQLite tests do not prove MySQL production behavior.
- **Next:** Review this candidate endpoint shape. Later phase workflow actions must follow the approved transition and authority rules; this read does not imply those actions exist.

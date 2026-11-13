# D-02/D-03 — formally submit an exact Design drawing revision

## Goal

Implement the already-published `submitDesignDrawing` OpenAPI operation so a Consultant Engineer can submit one complete immutable drawing revision to the Owner review workflow. Prevent Owner technical sign-off on a draft that has not been submitted.

## Authority and exact source

- Follow the existing operation at `POST /api/v1/projects/{projectId}/design/drawings/{drawingId}/commands/submit` and its `DesignCommandWire` fields.
- Require the current `design.drawing.submit` project grant, active Design appointment, current drawing-discipline assignment, and exact current CustomerAccount identity. The actor must have the existing Consultant discipline engineer role.
- Lock the same per-project concept-gate row used by concept decisions and transmittal issue. For Architectural drawings: unset gate blocks submission; enabled gate requires the latest exact-version concept approval and atomically persists an immutable Design-owned link to that concept submission, its approved decision, exact concept FileVersion, and business version; disabled gate permits submission without a concept link. Non-Architectural drawings do not consult this gate.
- Submission is a new immutable Design-owned fact linked to the exact existing revision row, source FileVersion, source business revision, record concurrency version, actor, company, and time. Do not mutate the drawing revision row or FileVersion.
- Inside the write transaction, lock and revalidate the current project and exact project drawing before deriving discipline, assignment, or source authority; then lock the exact revision and original FileVersion. If any current row is unavailable or no longer matches the requested project/drawing/revision/source, return before creating submission, audit, or outbox records.
- A revision can be submitted once. A corrected drawing is a new exact revision and gets its own submission fact.
- The Owner Technical Reviewer sign-off command requires this exact revision submission. This command is not a signature, issue/transmittal, contract activation, payment, or legal approval.

## Request behavior

Require the documented command envelope: exact command UUID/type, exact `design.drawing-revision` target ID and business version, expected concurrency version, exact `revisionId`, and an empty `fileVersionIds` array because the immutable revision already pins its source file. Reject unknown fields and target mismatch. Identical idempotent retries return the original receipt only after current authority and exact source checks; changed command reuse conflicts.

## Persistence and events

Create an append-only submission table with one row per revision and unique command ID. In one MySQL transaction write the submission, command receipt, Design audit, and typed outbox transition. Keep the current project, drawing, revision, and source FileVersion locked/revalidated. A failed or blocked submission writes none of these records.

## UI and contracts

Expose submission capability and current submission facts in the scoped revision workspace. Provide a bilingual, keyboard-operable Submit action only for the assigned Consultant Engineer when the exact revision is complete and current. Owner reviewer actions appear only for submitted revisions. Concept history exposes up to 100 newest drawings linked to that exact approved concept, plus localized exact-count/truncation status; disabled-gate submissions have no implied link. Display the Architectural gate's unset/approval-required states with links to the concept history; do not fabricate an approval.

Update Design OpenAPI, shared schema/fixture where needed, route inventory, BFF/parser types, and EN/AR UI together. Add MySQL and web regression sources for success, replay, conflicts, stale/revoked/wrong-assignment/foreign FileVersion, concept-gate states, no writes on denial, and sign-off denial before submission.

## Verification boundary

Use existing synthetic Design project/accounts; never add permission grants to a shared/global preview seeder. Add regression sources but run no checks until the coordinated bulk verification. No signature, issue number, transmittal, external notice, or Site/Contract effect is created.

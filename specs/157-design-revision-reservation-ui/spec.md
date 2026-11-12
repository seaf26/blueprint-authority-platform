# Design revision reservation UI

## Status

Implementation added; automated and browser verification is deferred to the bulk phase.

## Scope and current implementation

The revision history displays existing revisions and offers evidence upload only after a revision is reserved, but the page has no way to reserve one. The API already implements `POST /api/v1/projects/{projectId}/design/drawings/{drawingId}/revisions`, requiring `command_id` and `revision_code`. It normalizes revision codes case-insensitively, records a resumable reservation, and enforces `design.revision.upload`, a matching active Design appointment, and active assignment to the drawing discipline. A duplicate code or frozen discipline is rejected.

Add a bilingual revision-code form to the existing revision history page, with a strict same-origin route and a BFF adapter that uses the current server session and validates the reservation response. After create/replay, refresh the page so the returned `awaiting_evidence` revision is listed and its existing exact-evidence upload form becomes available. Do not alter API authorization, revision code rules, or evidence behavior.

## Sources of truth

- `contracts/openapi/phases/design.yaml`: `ReserveDesignDrawingRevisionWire`, `DesignRevisionEnvelope`, and the revision reservation endpoint.
- `apps/api/app/Modules/Design/Http/Controllers/ReserveDesignDrawingRevisionController.php` and `DesignDrawingRevisionService.php`: fields, result/status behavior, normalized duplicate check, frozen-discipline rejection, and current grant/appointment/assignment requirements.
- `apps/api/tests/Feature/Design/DesignDrawingRegistrationTest.php`: assigned Consultant reservation and reader-without-upload-permission denial cases.
- Existing revision-history page, BFF session helpers, and dashboard locale dictionary.

## Synthetic data and local acceptance identities

- Use the local synthetic Design project/drawing from `LocalDesignRevisionPreviewSeeder.php` and reservation fixtures in `DesignDrawingRegistrationTest.php`; successful UI acceptance needs a revision-upload authorized actor.
- `preview.design-consultant@example.test` is present in `apps/web/src/server/auth/preview-login.mjs` and seeded by `LocalDesignRevisionPreviewSeeder.php`. The seeder currently grants only `design.workspace.read`; it does not grant `design.revision.upload`. Reservation also requires the current active Design appointment and discipline assignment. Record this identity limitation for bulk browser acceptance; do not silently elevate the grant or create credentials.
- The seeder's private password source is `DESIGN_PREVIEW_PASSWORD` or its existing `SITE_PREVIEW_PASSWORD` fallback. Never place a password value in repository files, Notion, fixtures, or logs.
- No business decision blocks implementation; server-side contract rules are explicit.

## Acceptance criteria

1. English and Arabic revision history exposes a required revision-code form with the contract's 64-character maximum and localized pending/result/error text. Arabic is RTL; the revision code remains in its natural direction.
2. The same-origin POST validates origin, CSRF, project/drawing UUIDs, JSON content type, exact keys, command UUID, and revision-code length/non-whitespace before the server-held session adapter is called.
3. The BFF submits only `command_id` and `revision_code` to the API with the current bearer session, validates project drawing/revision identity and the `awaiting_evidence` state, and distinguishes create from identical replay.
4. Success refreshes the revision history. Duplicate code, frozen discipline, forbidden assignment, inaccessible drawing, invalid request, expired session, and unavailable/network outcomes have clear localized messages.
5. The command ID remains stable for a retry of the same pending submission and resets after a field edit or terminal response; pending state prevents duplicate concurrent submission.
6. No grant, role, appointment, assignment, business rule, or API contract is widened or changed.

## Dependencies and expected files

- Depends on the implemented revision reservation API and current Design revision read/evidence upload BFF.
- Expected changes: `apps/web/src/server/auth/dashboard-data.mjs`, `apps/web/src/server/auth/dashboard-data.d.mts`, `apps/web/src/server/auth/bff.ts`, a new same-origin route at `apps/web/src/app/api/design/projects/[projectId]/drawings/[drawingId]/revisions/route.ts`, the revision-history page, a new reservation form component in that page folder, English/Arabic dictionary entries in `apps/web/src/lib/i18n/dashboard-locale.ts`, one regression source under `apps/web/scripts/`, and this spec/checklist.

## Deferred bulk verification

- Run the focused route/BFF/source regression, relevant existing API registration lifecycle and authorization tests, Web lint/typecheck/build, and authenticated English/Arabic browser walkthrough in the agreed bulk pass.
- With authorized synthetic data, verify created/replayed reservations, duplicate case-insensitive revision code, frozen discipline, missing upload permission, wrong assignment, unauthorized account, invalid request, and unauthenticated states. Confirm refresh displays `awaiting_evidence` and enables the existing upload workflow.
- Current default Design preview grant is insufficient; use only an identity that already has the required permission or report the missing grant as an acceptance blocker.
- Do not mark D-02/W-03 or parent tasks Done from this UI slice; full acceptance and owner review remain required.

## Coding checkpoint — 2026-11-07

- Added the locale-aware reservation form, strict same-origin route, and server-side adapter aligned to the existing API contract.
- No API, grant, identity, seed, or business rule was changed. Tests and browser review remain deferred.

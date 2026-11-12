# Spec 124 — Design transmittal compose and issue dashboard

## Task brief

- **Task:** Add an authenticated Design Consultant Document Controller workspace to compose, upload, and issue an exact-revision transmittal from the existing project Design dashboard.
- **Owned scope:** Dashboard presentation, same-origin web BFF adapters for the already published Design commands, the local-only synthetic Design Document Controller preview identity required to exercise the screen, and this spec.
- **Out of scope:** API/business-rule changes; Owner receipt or reviewer assignment; review-clock/SLA fields; email or other delivery; signature; changing the Engineer's grant; changing revision status policy; deployment; seeding or database mutation during this task.
- **Data policy:** Synthetic local preview records only. No company or project data from outside this repository's local fixtures.
- **Verification policy for this batch:** Add needed test sources only if separately authorized and scoped; do not run tests, lint, typecheck, build, browser walkthrough, contract validation, diff checks, seeders, or database mutations. Defer all execution checks to the later bulk phase.
- **Next dependency:** Local MySQL service and existing Owner/project prerequisites must be available before an operator can seed and exercise this preview. Owner receipt and SLA policy remain separate tasks.

## Source contracts and current behavior

### Existing API routes

All paths below are under `/api/v1` and are already present in `apps/api/routes/api.php` and `contracts/openapi/phases/design.yaml`:

1. `POST /projects/{projectId}/design/transmittals`
   - JSON body is exactly `{ commandId, includedRevisionIds }`.
   - `includedRevisionIds` is a nonempty, unique array of revision UUIDs (maximum 100).
   - Result is a draft with server-derived Owner recipient, pinned revision IDs, nullable cover-letter FileVersion ID, and `record_version`.
2. `POST /projects/{projectId}/design/transmittals/{transmittalId}/commands/upload-cover-letter`
   - Multipart form fields are exactly `commandId` and `file`.
   - Returns the attached cover-letter FileVersion ID, or a pending-upload response requiring retry with the same command ID and file.
3. `POST /projects/{projectId}/design/transmittals/{transmittalId}/commands/issue`
   - JSON body is exactly `commandId`, `commandType: design.transmittal.issue`, `target` (`recordType: design.transmittal`, exact `recordId`, `businessVersion: 1`), `expectedConcurrencyVersion`, and the exact ordered `fileVersionIds` for the draft's included revision snapshot.
   - A conflict returns 409; invalid or incomplete exact packages fail closed; replay is permitted only for the same command fingerprint.

The services recheck the current project grant, Consultant Document Controller role, Design appointment, and discipline scope. They pin exact revision evidence and a transmittal-owned cover-letter FileVersion. The server assigns issue number, recipient, and issue time. The UI must not synthesize any of those values.

### Revision discovery

- Existing `GET /projects/{projectId}/design/drawings` and `GET /projects/{projectId}/design/drawings/{drawingId}/revisions` supply project drawing metadata and revision identities.
- `ProjectDesignDrawingRevision` exposes `revisionId`, `revisionCode`, `status`, nullable `fileVersionId`, `recordVersion`, `businessVersion`, and timestamps. It intentionally exposes no private evidence locator or bytes.
- The compose UI may offer revisions with a non-null exact `fileVersionId`; it must show each revision's current status and exact version reference, and submit only the selected revision IDs. The API remains authoritative and rejects stale/inaccessible evidence. Do not add a new restriction such as “approved only” unless an existing contract explicitly requires it.

## Authorization and local preview data

### Runtime authority

The screen is available only to the current account that has project-scoped `design.transmittal.issue`, the `consultant-document-controller` role, a current Design appointment authorizing that role, and access to each selected revision's discipline. Hiding or showing the form is convenience only; each BFF command must still rely on the API's current authorization check. API denial renders a localized denied/unavailable state and must not issue a package.

### Synthetic records and setup

- Existing seed source: `apps/api/database/seeders/LocalDesignRevisionPreviewSeeder.php`, command `php artisan design:preview-seed` (read-only reference here; do not run it).
- Existing synthetic Design company/project/drawing/revision: constants in that seeder; project UUID `fb2d6a10-59f9-4ed7-9e02-471d263e8877`.
- Existing Design Engineer login: `preview.design-consultant@example.test`, role shortcut “Design consultant”. Its project grant remains exactly `design.workspace.read` with role `consultant-discipline-engineer`; it must not gain issue authority.
- New separate preview login: `preview.design-document-controller@example.test`, role shortcut “Design document controller”. Add a deterministic local-only user/customer account and project-scoped grant containing `design.transmittal.issue` and `design.workspace.read`, role `consultant-document-controller`, phase Design, Structural discipline, and the existing synthetic project. Extend the synthetic appointment's authorized role list to include this separate controller role while preserving the Engineer role and Engineer grant unchanged. Seeder reruns must validate deterministic records and fail on identity/grant collisions rather than overwrite unrelated identities.
- The API seeder reads `DESIGN_PREVIEW_PASSWORD`, falling back only when unset to `SITE_PREVIEW_PASSWORD`, from the operator's private `apps/api/.env`. The local Web role shortcut reads `LOCAL_PREVIEW_LOGIN_PASSWORD` from `apps/web/.env.local`; it must match the selected API value. Never print, copy, or place a password value in repository files, command output, Notion, or this spec.
- **Transmittal-specific starting state:** The current seed creates one Structural drawing revision with exact private synthetic evidence, but no transmittal row, cover-letter FileVersion, or issue number. The new Document Controller account/grant and appointment authorization are currently absent. After the operator explicitly seeds in a working local environment, use the dashboard to create the draft and upload a synthetic PDF cover letter through the normal upload flow. No manually inserted transmittal row or separate transmittal seed is needed.
- Do not execute seeding or mutate the DB in this task. If MySQL or the Owner/project prerequisites are unavailable, the preview remains unseeded; state that prerequisite rather than weakening guards.

## Dashboard flow and acceptance criteria

1. **Discovery and empty/loading/error states**
   - The existing Design drawing register remains readable in English and Arabic.
   - Its compose section loads drawing revisions through the existing authenticated BFF. While revision histories load, the UI presents a localized pending status; for no evidence-bearing revisions it explains that revisions need exact uploaded evidence first; inaccessible and unavailable states remain distinct and contain no fabricated revisions.
   - Each candidate shows drawing number/title, discipline, revision code/status, business version, and file-version reference. Technical IDs and authored values use natural direction (`dir="auto"` or LTR for UUIDs); layout uses logical CSS spacing.
2. **Create draft**
   - User selects one or more evidence-bearing revisions; empty selection cannot submit.
   - The UI creates a new UUID command ID and posts only `commandId` plus selected `includedRevisionIds` to the same-origin BFF route.
   - On a valid draft response, show exact selected revision references and the current record/concurrency version. The user can then upload the cover letter.
   - A 401 requires sign-in; a 403/404 shows localized project/role denial; a 409/replay conflict asks the user to refresh and reselect; 422 asks for a valid current selection; service/network failure allows retry without falsely claiming a draft exists.
3. **Upload cover letter**
   - The user chooses one local file and submits it with a fresh command UUID through a same-origin multipart BFF route. Browser code must not send bearer tokens or storage metadata. If the selected file is a PDF, show it in an in-page blob preview and release its object URL when the file changes or the component unmounts; do not impose file-type restrictions beyond the existing upload API.
   - A successful attached result shows only the FileVersion ID and attached state. The existing API increments draft `record_version` once on attachment, but does not return that new version; after a definitive attached response, the UI advances the displayed expected version by one. A pending 202 response does not advance it; the user retries the same upload with the same command ID and unchanged file, preserving retry state in the current page session without silently creating another command ID.
   - A 401, denial, conflict/reused command, invalid file, or service failure gets a localized actionable message. No email or delivery claim is shown.
4. **Issue exact package**
   - Before enabling issue, show a confirmation summary of the selected revisions and the attached cover-letter FileVersion ID. Explain that issue creates an immutable numbered record and does not start an Owner review clock.
   - Cover-letter attachment increments `record_version` once in the existing repository, while its upload response omits the new version. For a newly created draft with one successful attachment, submit `create.record_version + 1`; API concurrency validation remains authoritative and conflicts require reload.
   - The BFF issues using a fresh command UUID, target business version 1, and the ordered `fileVersionIds` belonging to those selected revision snapshots. The cover-letter FileVersion is validated separately by the API and is not included in this list. Do not derive or substitute IDs from display labels.
   - Disable duplicate submissions while pending. On 200/201, show the server-returned issue number, sent status, business version, the cover-letter FileVersion ID, and exact revision references; clear any command retry state only after a definitive response. The current issue result contains no timestamp, so do not display or synthesize one.
   - On 409 stale/conflicting draft, do not retry under a new command automatically; instruct the user to reload the current Design state. On 422, keep the draft and cover letter visible with a clear incomplete/current-evidence message. On 401, denied, or unavailable, never imply the package was issued.
5. **Localization and accessibility**
   - All new user-facing copy comes from `dashboardMessages` dictionaries for `en` and `ar`.
   - Root UI sets the active `lang` and `dir`; Arabic uses RTL with logical spacing, keyboard-operable checkboxes/actions, visible focus, associated labels, and live status/error announcements. The current issue result has no date field, so the UI does not invent or format an issue timestamp.
   - The page does not expose Owner receipt controls, reviewer assignment, SLA/review-clock fields, actual notification delivery, or signature actions. No date formatting is needed because the current issue result has no date field.

## Implementation file boundaries

Expected owned files:

- `specs/124-design-transmittal-dashboard-ui/spec.md`
- `apps/web/src/app/(main)/dashboard/projects/[projectId]/design/page.tsx`
- New compose form/component under `apps/web/src/app/(main)/dashboard/projects/[projectId]/design/`
- `apps/web/src/lib/i18n/dashboard-locale.ts`
- `apps/web/src/server/auth/bff.ts`
- `apps/web/src/server/auth/dashboard-data.mjs` and `.d.mts` only for typed session-aware transmittal create/upload/issue adapters
- Same-origin route handlers under `apps/web/src/app/api/design/projects/[projectId]/transmittals/` for create, cover-letter upload, and issue
- `apps/web/src/server/auth/preview-login.mjs` and `.d.mts`, `apps/web/src/lib/auth/login-flow.mjs`, login locale strings, and preview login component only to add the isolated role shortcut
- `apps/api/database/seeders/LocalDesignRevisionPreviewSeeder.php` only to create the deterministic separate Document Controller preview identity/grant and authorize that role in the same synthetic appointment. No API/controller/service/model/migration/contract changes.
- Today's operational journal entry, per repository journal rules.

Do not modify existing site, Tender, Project, shared UI components, or unrelated dirty files.

## Deferred checks (not run in this implementation batch)

Bulk verification must cover web lint/typecheck/build, focused adapters and route tests, API Design transmittal regression tests, seeder idempotency/collision checks, Design OpenAPI/contract validation, and an authenticated EN/AR browser walkthrough using the separate local Document Controller shortcut. The database must be local MySQL and the required existing synthetic Owner/project records must be present before explicitly running the local-only seeder. No task status should be advanced until the full result is bulk-verified and reviewed by the owner.

## UX continuation — 2026-11-10

- Draft creation and transmittal issue confirmation now use the shared bilingual in-app dialog with page locale and RTL direction. The dialog retains the exact selected revision list and uses the same existing create/issue command paths after confirmation; no browser-native confirmation remains.
- A localized source regression was added to `apps/web/scripts/design-transmittal-localization.test.mjs`. It is deferred to the coordinated verification batch.

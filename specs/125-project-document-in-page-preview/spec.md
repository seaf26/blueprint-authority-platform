# Project document in-page preview

## Goal

Allow an authorized Owner to preview an exact registered project-document file in the dashboard without downloading it first. Preserve the accepted PL-04 exact-file boundary: the browser requests one immutable FileVersion through the authenticated same-origin BFF, and the API rechecks current Owner procurement authority and exact project/document/business-version/FileVersion membership for every request.

## Current implementation

- The Project Documents page is `apps/web/src/app/(main)/dashboard/projects/[projectId]/documents/page.tsx`; `project-document-register.tsx` displays the registered exact FileVersion and provides preview/open actions.
- The page resolves English/Arabic locale and RTL. Register and preview labels use the dashboard locale dictionary; identifiers and filenames are isolated in natural LTR direction.
- API route `GET /api/v1/projects/{projectId}/documents/{documentId}/versions/{businessVersion}/files/{fileVersionId}/content` is registered in `apps/api/routes/api.php` and described in `contracts/openapi/phases/tender.yaml`. The controller returns a private no-store octet stream; service authorization rechecks current Owner project authority and exact immutable file membership.
- Same-origin BFF route at `apps/web/src/app/api/projects/[projectId]/documents/[documentId]/versions/[businessVersion]/files/[fileVersionId]/content/route.ts` proxies one exact file under the current session.
- `specs/117-pl04-project-document-revoked-authority/spec.md` describes the API revocation regression and its synthetic test-only data. This UI slice does not change API policy or contract.

## Current checkout state

The implementation described under Scope is now present in the shared checkout, including the exact-file BFF route, bounded PDF/image preview, bilingual labels, and direct exact-file link. Source regressions and acceptance checklist were added for the bulk phase; no checks were run while coding. Treat implementation as unverified until the deferred gates pass.

## Scope

- Add a same-origin GET route that validates the complete exact-file tuple, obtains the current server-side session credentials, calls the API route, and proxies only a valid exact-file stream with private/no-store and `nosniff` headers.
- Add an accessible preview action for PDF and browser-renderable image files. Fetch the exact tuple on user action, stream into a bounded buffer (20 MiB maximum), verify the file signature agrees with the registered allowlisted media type, create a temporary object URL, show an in-page preview, and revoke the URL when the preview changes, closes, or the component unmounts. Keep exact downloads as a separate direct streamed link.
- For unsupported file types, explain that inline preview is unavailable and expose the existing exact-file response as a user-initiated open/download action. Do not attempt to interpret untrusted HTML or execute active content.
- Localize all register and preview UI copy in English and Arabic. Preserve `lang`, `dir`, RTL-aware layout, and natural LTR presentation for filenames and opaque FileVersion identifiers.
- Keep upload behavior unchanged. Do not add bulk download/export, signed URLs, a file viewer provider, a new permission, or API/business workflow changes.

## Synthetic preview data

No production data is used. An Owner can create the preview record via the existing upload form on the Project Documents page using a synthetic PDF such as `sample-boq.pdf` containing a simple title and table, plus an optional PNG/JPEG. The form registers the bytes through the normal API and private ControlledEvidence object store; the resulting record appears in the existing Project Documents register with its immutable FileVersion ID. The preview must use the server-returned `projectId`, `documentId`, `version`, and `fileVersionId`; never accept an arbitrary storage locator or a caller-selected owning record.

- Existing synthetic preview project: `fb2d6a10-59f9-4ed7-9e02-471d263e8877`, owned by the synthetic Owner account `d3ff46d0-ec08-4728-973a-b863b3424d25`. The related synthetic Site contract is `c2000000-0000-4000-8000-000000000001`. These IDs are defined by `LocalSiteTeamPreviewContractSeeder` and reused by the Design/Site preview seeders. Project document preview records are stored in the local API database and private ControlledEvidence store after upload; this task adds no preview-document seed and must not run a database seeder or alter local data.
- For a repeatable API regression fixture, `apps/api/tests/Feature/Projects/ProjectDocumentRegisterTest.php` creates `Synthetic Owner`, `Synthetic Project Documents`, a BOQ titled `Bill of quantities`, and `boq-v1.pdf` with body `synthetic BOQ contents` inside `RefreshDatabase` and fake local storage. Feature tests authenticate with `Passport::actingAs`; they require no email/password.
- Browser login is the temporary local Owner preview role. The current ignored `apps/web/.env.local` sets `LOCAL_PREVIEW_OWNER_EMAIL=local-tender-preview+smkmbsjwbhnm@example.test`. Set `LOCAL_PREVIEW_LOGIN_ENABLED=true` and `LOCAL_PREVIEW_LOGIN_PASSWORD` (minimum 16 characters) in that same Web environment. Set the matching private `SITE_PREVIEW_PASSWORD` in `apps/api/.env`; from `apps/api`, the existing `php artisan site:preview-seed --accounts-only` command refreshes the password only for verified synthetic preview users and creates the Consultant/Contractor preview identities. The Owner identity is refreshed only if its linked user already exists and has a `.test` email and preview name. Do not commit or print either password value. Do not run the seeder as part of this UI task.
- If the expected Owner login identity is absent, the page cannot be previewed until the local preview account/project prerequisites are provisioned. After Owner sign-in, upload a synthetic `sample-boq.pdf` and optional PNG/JPEG through the normal Project Documents form; the returned register row is the authoritative source for the exact four-part preview tuple. Do not widen roles or create a new account as part of this UI slice.

## Acceptance criteria

1. A current authorized Owner can choose Preview on a listed PDF or image and see that exact registered file inside the page without a forced download.
2. The browser request contains only the exact project/document/business-version/FileVersion tuple from the register and goes through same-origin session handling; it contains no bearer token or storage locator.
3. The API's current authority and exact membership checks remain in force on each open. A stale, revoked, replaced, or guessed tuple produces a localized unavailable/denied state and no preview bytes.
4. Preview object URLs are revoked after close, selection change, or unmount; filenames and opaque IDs are rendered safely as text.
5. Unsupported content types are not rendered as active HTML or script; the interface explains the limitation and allows only a deliberate exact-file open/download action if the BFF response is valid.
6. English and Arabic copy is complete; Arabic direction stays RTL, while filenames and opaque identifiers remain readable in LTR isolation.
7. Loading, empty, failed, inaccessible, and unsupported-preview states are understandable and keyboard accessible.
8. Preview memory use is bounded to 20 MiB and bytes are signature-checked before assigning an active PDF/image MIME type; direct downloads remain server-streamed and do not buffer the entire file in browser memory.
9. No API contract, business permission, database schema, upload behavior, financial, email, signature, or production behavior changes.

## Dependencies and files

- Approved exact-file decision: `specs/019-controlled-evidence-contracts/pl04-delivery-decision.md`.
- Existing API/revocation detail: `specs/117-pl04-project-document-revoked-authority/spec.md`.
- Existing shared code: `apps/web/src/server/auth/bff.ts`, `apps/web/src/server/auth/dashboard-data.mjs`, `apps/web/src/server/auth/dashboard-data.d.mts`, `apps/web/src/lib/i18n/dashboard-locale.ts`, and the Project Documents page/register.
- Add one same-origin route at `apps/web/src/app/api/projects/[projectId]/documents/[documentId]/versions/[businessVersion]/files/[fileVersionId]/content/route.ts`.
- Likely change the Project Documents register component and both locale dictionaries; change only the BFF/data adapters needed for the authenticated byte proxy.
- API and OpenAPI are already present; change them only if source inspection proves the established route does not satisfy this exact tuple.

## Deferred bulk verification

Do not run checks during coding. Once the implementation batch is complete, verify in one bulk phase:

- Web unit/source coverage for exact tuple validation, denied/unavailable upstream responses, safe content types, and object-URL cleanup.
- API exact-file route and revoked-authority regressions, plus broader PL-04 focused access matrix.
- Web lint, typecheck, and production build.
- Authenticated local browser walkthrough in English and Arabic for PDF/image preview, unsupported type, empty/loading/error/denied states, and keyboard use.
- Contract/OpenAPI validation only if the API route or schema changes.

PL-04 stays In Progress until its full acceptance matrix and hosted delivery evidence are complete. This subtask alone does not change Notion status.

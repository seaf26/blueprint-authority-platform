# Tender addendum current-document preview

## Goal

Let an authorized Owner review the exact current BOQ, conditions, and specification files inline while preparing an addendum, without leaving the Tender addenda page.

## Current behavior and gap

- `apps/web/src/app/(main)/dashboard/tenders/[tenderId]/addenda/page.tsx` lists current project-document titles, kinds, versions, filenames, and opaque FileVersion IDs, but offers no in-page preview.
- `tenderAddendumWorkspace` returns the current document's exact `projectId`, `projectDocumentId`, business `version`, `fileVersionId`, `filename`, and registered `mediaType`.
- The exact-file API and same-origin BFF already exist at `/api/projects/{projectId}/documents/{documentId}/versions/{businessVersion}/files/{fileVersionId}/content`. The API rechecks current Owner Procurement Manager authority and exact immutable document membership for every request.
- `TenderPrivateFilePreview` already bounds browser buffering, signature-checks supported PDF/image/text formats, cancels stale requests, and revokes object URLs. Its path allowlist currently permits Tender BFF paths only.

## Implementation checkpoint

- The addenda page now embeds the existing shared preview and binds it to the workspace's exact project/document/business-version/FileVersion tuple.
- The preview validator accepts only the exact existing Tender document, prequalification-evidence, technical-bid, and Project document BFF route shapes; it rejects other origins, path families, URL credentials, query strings, and fragments.
- Addenda page and issue-form copy, including errors and empty states, now use both dashboard locales. Arabic establishes RTL while user-entered clarification text, filenames, and opaque IDs preserve natural direction.
- Code is present in the shared checkout. Tests, lint, typecheck, build, contract validation, and browser review remain deferred; implementation is not verified or owner accepted.

## Scope

- Add an addenda-page preview action for each listed current document, bound only to the tuple in `tenderAddendumWorkspace`.
- Extend the existing preview path allowlist to accept the exact same-origin Project-document BFF family, while preserving the Tender path family. Reject every other origin and path.
- Reuse the shared bounded reader, safe file handling, loading/error/unsupported states, download action, and object-URL cleanup.
- Localize addenda page copy and preview labels in English and Arabic; render the page with the correct `lang` and `dir`, while keeping filenames and opaque identifiers readable in natural LTR direction.
- Localize the addendum issue form's actions, empty state, and request errors in both languages.
- Make no API, permission, contract, database, seed, addendum publication, or document mutation changes.

## Synthetic data and login source

- No new data or account is created by this slice. The page consumes the synthetic local Tender and current project documents already returned by the existing workspace API.
- For repeatable API evidence, `apps/api/tests/Feature/Tender/TenderIssuedDocumentsReadTest.php` contains synthetic project documents and addendum cases; tests authenticate with `Passport::actingAs`, so no password is required. For project exact-file delivery and revocation behavior, use `apps/api/tests/Feature/Projects/ProjectDocumentRegisterTest.php` and `specs/117-pl04-project-document-revoked-authority/spec.md`.
- For a local browser walkthrough, use the existing login page's **Sign in as Owner** preview button, backed by the ignored `apps/web/.env.local` preview-login settings and existing synthetic Owner account. The expected browser role is Owner Procurement Manager with current `tender.publish` scope for the Tender's project. Never store or print password values in this spec. If the seeded Owner lacks this exact grant or the Tender workspace has no current documents, use only existing local preview provisioning and synthetic uploads; do not widen a grant as part of this UI slice.

## Acceptance criteria

1. Each current document row has a preview control that requests only its exact project/document/business-version/FileVersion tuple through the same-origin BFF.
2. The page can preview a supported file in place; unsupported or oversized content gives a clear message and retains the exact-file download action.
3. The preview refuses non-same-origin URLs and paths outside the explicit Tender and Project exact-file BFF families.
4. A failed/revoked/stale API request displays no bytes; the API's existing current-authority and exact-membership checks remain effective.
5. Preview requests are bounded, format-checked, safely rendered, and cleaned up on close, another preview, or unmount.
6. English and Arabic page copy is complete, Arabic page direction is RTL, and filenames/FileVersion IDs remain readable.
7. Empty, loading, unavailable, denied, and unsupported states are understandable and keyboard accessible.
8. No tests or checks are run during this coding batch; all source regressions, web checks, API checks, and browser walkthroughs remain queued for the later bulk verification phase.
9. No API contract, authorization, business workflow, local data, account, email, price-opening, signature, or production behavior changes.

## Files

- `apps/web/src/app/(main)/dashboard/tenders/[tenderId]/addenda/page.tsx`
- `apps/web/src/app/(main)/dashboard/tenders/[tenderId]/addenda/tender-addendum-actions.tsx`
- `apps/web/src/app/(main)/dashboard/tenders/[tenderId]/documents/private-file-preview.tsx`
- `apps/web/src/lib/i18n/dashboard-locale.ts`
- This spec and `tasks.md`.

## Deferred bulk verification

- Review source regressions for both the Tender and Project preview path families, invalid origins/paths, bounded bytes, and object-URL cleanup.
- Run API exact-file authorization and revoked-authority coverage, Web lint/typecheck/build, and authenticated Owner browser walkthroughs in English and Arabic.
- No task-tracker status change follows from this UI slice alone.

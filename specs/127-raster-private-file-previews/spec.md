# Raster previews for private evidence

## Goal

Let users inspect common scanned evidence in the same private, bounded preview surface already used for PDFs and safe text. Apply the same behavior to Tender document previews, Tender technical-review CVs, and Design drawing-revision evidence.

## Current implementation

`apps/web/src/lib/tenders/private-file-preview.mjs` streams at most 20 MiB and classifies PDF, safe UTF-8 text, and PNG/JPEG/WebP signatures. Tender documents, technical-review CVs, and Design revision evidence render supported formats inline. The technical-review CV preview uses a same-origin authenticated route, aborts stale/in-flight work on close, member switch, or unmount, and revokes its object URL on cleanup or image decode failure.

## Scope

- Recognize PNG, JPEG, and WebP by file signature only. Do not trust the filename, declared media type, or upstream header to choose the preview format.
- Preserve the existing 20 MiB streaming limit, abort behavior, exact authenticated file routes, download link, and short-lived object URL cleanup.
- For the technical-review CV preview, abort an in-flight fetch/stream when the preview is closed, a different member is selected, or the component unmounts. Revoke its object URL on close, member switch, unmount, and image decode failure. Keep the existing same-origin CV route and 20 MiB bound.
- Render images with a responsive contained image surface and accessible alt text/title. Continue rendering PDFs in the viewer and safe text as text.
- Keep SVG, GIF, TIFF, archives, office files and unknown bytes unsupported. No third-party viewer, remote fetch, signed URL, OCR, or server conversion.
- Localize the unsupported-message copy to explain that PDF, PNG, JPEG and WebP are previewable; retain EN/AR and RTL behavior.

## Data and local access

- Data sources are synthetic only: Tender records/bids in the existing local preview database and `contracts/fixtures/tender.fixture.json`; Design drawing revision evidence from `LocalDesignRevisionPreviewSeeder` (`php artisan design:preview-seed`) and the synthetic structural drawing/PDF. A synthetic PNG/JPEG/WebP can be attached through the existing scoped upload flow when the local preview data is prepared.
- Local Tender review access uses the `owner` preview sign-in shortcut backed by `LOCAL_PREVIEW_OWNER_EMAIL` in `apps/web/.env.local`; current local value is `local-tender-preview+smkmbsjwbhnm@example.test`. Local Design consultant access uses `preview.design-consultant@example.test`; Owner review access uses the Design role shortcuts described in spec 126.
- Local preview sign-in requires `LOCAL_PREVIEW_LOGIN_ENABLED=true`, development mode, a local app/API host, and `LOCAL_PREVIEW_LOGIN_PASSWORD` matching the API preview password configuration. Password values are private environment data and must never be copied into a spec, commit, or chat.
- No seeder, upload, database mutation, or browser sign-in is performed during the coding phase.

## Acceptance criteria

1. The shared bounded reader returns raster image bytes only for valid PNG, JPEG, or WebP signatures and only within the configured byte cap.
2. Oversize, truncated, malformed, SVG, GIF, office, archive, or unknown files are not embedded and show the existing localized unsupported or retryable failure state.
3. Tender document preview, technical CV preview, and Design revision evidence preview display supported raster images inline, with contain sizing and accessible labels.
4. Closing, switching members, or unmounting the technical-review CV preview aborts the in-flight same-origin fetch/stream and revokes its object URL. An image decode failure revokes and clears the current object URL before showing the unsupported state. The existing 20 MiB bound remains in force. Download links continue to request the exact authenticated original file.
5. English/Arabic language, direction, identifiers and current server-side authorization behavior remain intact.

## Dependencies and files

- Depends on the existing private-file streaming routes and BFF authorization; no API or data contract change.
- Expected files: `apps/web/src/lib/tenders/private-file-preview.mjs`, its declaration, the Tender document preview, `apps/web/src/app/(main)/dashboard/tenders/[tenderId]/evaluation/technical/technical-review-workspace.tsx`, Design revision evidence preview, transmittal file preview, their EN/AR dictionary copy, and this task spec/checklist.

## Deferred verification

Add focused signature/bounds/component regressions during the bulk verification phase. Run the relevant Web scripts, typecheck/build and authenticated EN/AR walkthrough only after the coding batch is complete. Do not run tests, seed data, or sign in during implementation.

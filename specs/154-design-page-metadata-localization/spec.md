# Design page metadata localization

## Status

Code added; verification is deferred to the bulk phase.

## Scope and current implementation

The Design drawing register and Design transmittal review screens already render localized English/Arabic page content, but their Next.js metadata exports hardcode English titles and descriptions. Replace those static exports with locale-aware metadata using the existing dictionary copy selected by the ba_locale cookie.

This is presentation-only. Do not change page permissions, API requests, workflow commands, rendered content, or metadata for unrelated dashboard modules.

## Sources of truth

- The existing workspace.design locale dictionary for the drawing register title and description.
- The existing workspace.design.transmittalReviewPage dictionary for the review page title and description.
- Existing cookie-based locale resolution and Next.js server metadata patterns in Design comment/revision pages.

## Synthetic data and local acceptance identities

- Metadata rendering requires no seeded business record; it is derived from the existing locale cookie and dictionary.
- For an authenticated page walkthrough, use the existing local Design preview identities in apps/web/src/server/auth/preview-login.mjs and the local seeders LocalDesignRevisionPreviewSeeder.php / LocalTenderRegistrationPreviewGrantSeeder.php only when their existing local guards and grants fit the page.
- The Design seeder reads the private DESIGN_PREVIEW_PASSWORD or SITE_PREVIEW_PASSWORD source. Never copy a password value into repository files, Notion, logs, or fixtures.
- If the local preview identity lacks the route's required read permission, defer the page walkthrough; do not widen grants or seed a new account for metadata presentation.

## Acceptance criteria

1. The Design drawing register document title and description use the current English/Arabic locale.
2. The Design transmittal review document title and description use the current English/Arabic locale.
3. Locale defaults and RTL/LTR page behavior remain the same as the rendered page.
4. No business data, authorization, API, workflow, or route behavior changes.

## Dependencies and expected files

- Depends on the existing Design page dictionaries, resolveDashboardLocale, and Next.js cookies() server API.
- Expected changes: Design register page.tsx, Design review page.tsx, the existing Design localization regression source, this spec, and its checklist.

## Deferred bulk verification

- Run the focused metadata/source regression with the Design Web checks.
- Run Web lint, typecheck, and production build in the bulk pass.
- Confirm both locale metadata outputs using the existing local preview session if the page grants allow access; no new seed or credential is required.
- Keep D/W parent tasks open until full acceptance and Owner review.

## Coding checkpoint — 2026-11-07

- The drawing register and transmittal review now use their existing localized dictionary titles/descriptions for document metadata.
- Added source assertions to the Design revision localization regression. No tests or checks were run; verification remains queued for the bulk pass.

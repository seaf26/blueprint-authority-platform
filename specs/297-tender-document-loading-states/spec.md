# T-03/T-04/W-05 Tender document loading states

## Scope

Add route-level loading UI for the Contractor's issued Tender documents and addenda workspaces. The state must be immediate, bilingual, RTL-aware, and contain no private package content while the role-scoped workspace is loading.

## Acceptance

1. `/dashboard/tenders/[tenderId]/documents` and `/addenda` each render an explicit loading card with a localized title and description.
2. Loading uses the current account locale as a fallback because Next.js loading components receive no route parameters. The loaded page continues to apply the exact authorized project's locale and timezone.
3. English uses LTR and Arabic uses RTL; loading containers expose `aria-busy="true"`.
4. Loading states contain no names, file names, FileVersion IDs, storage metadata, bid data, company records, prices, or financial-envelope information.
5. No API, authority, storage, acknowledgement, clarification, submission, or business behavior changes.

## Regression and verification

- `apps/web/scripts/tender-issued-documents-preview.test.mjs` covers each screen's own localized title and description, locale direction, busy state, and absence of private Tender fields including names, storage, bid, envelope, company, file, and price-related content.
- Run that source regression, web lint/typecheck/build, and authenticated Contractor EN/AR walkthrough in the coordinated Tender/Web bulk pass. No executable checks were run for this implementation checkpoint.

## State

Implementation source and deferred regression are added. T-03/T-04/W-05 remain open pending the coordinated verification pass and Owner review.

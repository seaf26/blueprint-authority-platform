# D-07 — Show revision decision state in the evidence preview

## Scope and source

This UI slice makes the exact drawing revision's existing decision state visible while its private evidence is open. It contributes to BA-D19 AC5 and does not complete D-07 or PL-15.

Source of truth: BA-D19 AC5 as mapped in `specs/005-design-contracts/verification.md`, the `DesignDrawingRevision.status` enum in `contracts/openapi/phases/design.yaml`, and the revision-history UI contract in specs 120/121.

## Current implementation and gap

- The revision-history table already displays localized labels for awaiting evidence, draft, pending approval, approved, and rejected.
- The Design OpenAPI enum also permits `submitted` and `frozen`, but the Web parser rejects those valid contract values and the locale dictionaries have no labels for them.
- The in-page evidence preview receives the revision code and locale but not its status, so the decision state disappears when the user opens the file.

## Implementation checkpoint

- Expanded the Web projection parser to accept the seven existing OpenAPI status values while continuing to reject out-of-contract values.
- Added English and Arabic labels for `submitted` and `frozen`; the page reuses one localized label in both the history row and exact revision preview.
- Added source regression assertions for contract status parity and preview display. The regression has not been run; all lint/type/build/browser verification is deferred to the bulk pass.
- The preview uses the private stream for the exact `{projectId, drawingId, revisionId}` route and must remain tied to that revision.

## Acceptance criteria

1. The Web revision parser accepts every status in the existing OpenAPI enum: `awaiting_evidence`, `draft`, `submitted`, `pending-ceo-approval`, `approved`, `rejected`, and `frozen`; it continues rejecting values outside that closed set.
2. Every accepted status has a localized English and Arabic label and appears consistently in the revision-history row and the open evidence preview for that exact revision.
3. The preview label is sourced from the existing revision projection; it does not derive approval, freeze, field eligibility, or supersession from CAD readiness or another revision. `frozen` is displayed as its contract state only and has no new mutation or release effect.
4. Revision code and opaque identifiers keep their natural direction within the active page locale. The preview remains usable with keyboard controls and existing loading/error/unsupported states.
5. The private evidence request, API contract, permissions, bytes, preview parser, and workflow decisions are unchanged.

## Dependencies and synthetic data

- Existing Design revision history BFF projection and private exact-revision preview from specs 116/120.
- Existing closed status enum in `contracts/openapi/phases/design.yaml`.
- Reuse synthetic revision records from `apps/api/tests/Feature/Design/DesignDrawingEvidenceDownloadTest.php`; the local browser preview record and consultant identity are defined by `specs/121-design-revision-preview-seed/`. Do not seed during this coding slice. Any password remains only in ignored local environment files.
- No Owner or Consultant decision beyond the already represented revision status is required.

## Expected files

- `apps/web/src/app/(main)/dashboard/projects/[projectId]/design/drawings/[drawingId]/revisions/page.tsx`
- `apps/web/src/app/(main)/dashboard/projects/[projectId]/design/drawings/[drawingId]/revisions/evidence-preview.tsx`
- `apps/web/src/server/auth/dashboard-data.mjs`
- `apps/web/src/lib/i18n/dashboard-locale.ts`
- `apps/web/scripts/design-revision-evidence-preview.test.mjs` (source regression only; do not run during implementation).
- This spec and `tasks.md`.

## Deferred verification

- [ ] Run focused Design preview source regression.
- [ ] Run relevant Web lint, typecheck, and production build in the bulk verification pass.
- [ ] Walk the authenticated preview in English and Arabic for approved, submitted, frozen, and rejected synthetic revisions when seeded data supports them.
- [ ] Review exact behavior before changing D-07 or BA-D19 status.

## Out of scope

Autodesk conversion/viewer, conversion lifecycle, frozen package/site-use labels, field eligibility decisions, new status values, API/database changes, private-file policy, and project task closure.

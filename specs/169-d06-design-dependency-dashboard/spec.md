# D-06 — Design coordination dependency visibility

> Historical read-only dashboard checkpoint. Its original acceptance and boundaries describe the 2026-11-11 visibility slice. The current recording and closure workflow is governed by [spec 324](../324-design-dependency-closure/spec.md); do not treat this checkpoint's former no-mutation boundary as current.

**Task:** Present the existing, scoped Design coordination-dependency read model in the Design workspace without extending the lifecycle or authority model.

**Authority:** [Design coordination dependency records](../028-design-dependency-records/brief.md), `GET /api/v1/projects/{projectId}/design/dependencies` in the Design OpenAPI contract, and the D-06 boundaries in [Design contract verification](../005-design-contracts/verification.md). The existing API and its current access checks remain authoritative.

## Current behavior and implemented slice

The existing API exposes only open coordination dependencies that pass the current project-scoped `design.workspace.read` policy and discipline visibility filter. It returns the two disciplines, recorded reason, responsible and recording customer-account identifiers, immutable record/business versions, and server-recorded time. A `404` deliberately conflates inaccessible and missing projects.

The Design dashboard now has a server-side loader and read-only project panel for these records. It validates the existing closed API shape, limits disciplines and status to the published vocabulary, and renders localized discipline names, source-authored reason, technical account identifiers, project-localized recorded time, and immutable versions. Loading, empty, inaccessible, and unavailable states are distinct. The guarded Design preview still seeds no dependency record, so its supported local preview is the empty state.

## Acceptance for the original read-only implementation checkpoint

1. The server-only dashboard loader calls only the existing project-scoped dependency `GET` route with the authenticated current session. It validates the closed public response shape, accepts only the approved five-discipline vocabulary and `open` status, and drops any uncontracted fields.
2. The Design page renders the returned records read-only in English and Arabic, including localized discipline labels, reason, account identifiers as left-to-right technical values, recorded time formatted with the active locale, and the immutable record version.
3. The panel has explicit loading, empty, inaccessible, and unavailable states. An unauthenticated session redirects to the existing login route; inaccessible and missing stay indistinguishable in the interface.
4. The panel contains no create, assign, close, reopen, escalation, export, history, SLA, digest, notification, or freeze control. It does not claim that an open dependency blocks any Design or Tender action.
5. The local Design preview seed, preview-login role map, API routes, OpenAPI, and existing authority policy remain unchanged. It uses no real data and documents no credentials.

## Dependencies and owned files

- Existing API controller and service: `ListDesignDependenciesController`, `DesignDependencyService`, and `DesignWorkspaceAccess`.
- Existing public API contract: `contracts/openapi/phases/design.yaml` (`DesignDependenciesEnvelope`).
- Existing server session transport: `apps/web/src/server/auth/dashboard-data.mjs` and `bff.ts`.
- Existing Design page and locale dictionary: `apps/web/src/app/(main)/dashboard/projects/[projectId]/design/page.tsx` and `apps/web/src/lib/i18n/dashboard-locale.ts`.
- Synthetic source regression only: `apps/web/scripts/dashboard-data.test.mjs`; it provides an allowlisted API response and does not require a local database or browser account.
- Local preview remains the existing synthetic Design roles. It intentionally seeds no dependency record, so the empty state is the supported local preview state.

Owned files:

- `specs/169-d06-design-dependency-dashboard/spec.md`
- `apps/web/src/server/auth/dashboard-data.mjs`
- `apps/web/src/server/auth/dashboard-data.d.mts`
- `apps/web/src/server/auth/bff.ts`
- `apps/web/src/app/(main)/dashboard/projects/[projectId]/design/page.tsx`
- `apps/web/src/lib/i18n/dashboard-locale.ts`
- `apps/web/scripts/dashboard-data.test.mjs`

## Boundaries recorded at the original checkpoint

- BA-D12 lifecycle completion is unresolved: no closer, resolution text, close time, freeze effect, or reinspection/release rule has been approved.
- BA-D15 review queues, ages, calendars, overdue status, recipient selection, email/in-app digest, and auto-approval remain out of scope. This panel must not calculate or imply any of them.
- BA-D16 exact-history PDF, export command, mutation/audit/export scope, and download policy remain unimplemented and gated by the approved PL-04 exact-file-only delivery boundary.
- CAD/provider behavior, signatures, Design appointment changes, candidate `design.dependency.record` acceptance, graph-cycle rules, and any new dashboard mutation remain outside this slice.

## Deferred bulk verification

Per the active batch instruction, do **not** run tests, seeds, lint, type checks, builds, browser walkthroughs, contract validation, or diff checks during this implementation batch. The later bulk pass must run:

1. The source regression for allowlisted dependency projection plus malformed, inaccessible, unauthenticated, and unavailable responses.
2. Focused API reads against disposable MySQL: current scoped access, owner-versus-consultant appointment behavior, discipline filtering, revocation, cross-tenant/guessed-ID denial, and no mutation from `GET`.
3. Web lint, typecheck, production build, and contract/OpenAPI validation.
4. Authenticated English/Arabic browser walkthroughs of populated, empty, loading, inaccessible, and unavailable panels, including RTL identifiers and locale date/number formatting. Use synthetic records only and never record credentials in evidence.

## Implementation checkpoint — 2026-11-11

- **Implemented:** the Design project page loads `projectDesignDependencies` in a server component and presents the allowlisted read-only dependency records. The panel includes loading/empty/inaccessible/unavailable states, EN/AR discipline labels and dates, natural-direction source text, LTR account identifiers, and immutable versions. No create/close/assign/export or lifecycle authority was added.
- **Regression sources:** `apps/web/scripts/dashboard-data.test.mjs` covers valid and malformed API payloads, inaccessible and unavailable responses, unauthenticated handling, and cross-project payload denial. The Design page includes the localized panel and preserves existing server session authorization.
- **Verification:** not run in this coding batch. D-06/W-05 remain open pending the planned web/API/contract checks, authenticated EN/AR walkthrough, independent review, and Owner acceptance.

This checkpoint remains open pending that bulk verification and Owner review.

# W-01 — Project and Contract context switchers

## Goal

Let a signed-in dashboard user move between projects and Contracts that the
current account can already read. These controls are navigation aids only; they
never grant access or replace the destination page's current authorization.

## Acceptance

1. The shared dashboard header lists only project IDs and labels returned by
   the current `GET /api/v1/projects` permitted-project projection. If that
   projection is denied or unavailable, the control contains no project data
   and still offers the existing Projects page.
2. Selecting a project opens its existing project overview. The overview and
   every destination continue to recheck server-side access; an ID in a URL or
   switcher is never treated as authority.
3. A Contract workspace lists only IDs returned by the current scoped
   `GET /api/v1/projects/{projectId}/contracts` projection, and only when the
   current Contract is present in that projection. Selecting another listed
   Contract preserves the current workflow suffix and query string, then the
   destination runs its existing authorization and exact-record checks.
4. Project names remain readable in their natural direction. Context controls
   support English/LTR and Arabic/RTL using logical layout and localized labels.
   Technical IDs are not displayed as human-readable Contract names.
5. No API, permission, business-state, cache, or workflow contract changes.

## Source and regression data

- Project choices come from the existing authenticated `permittedProjects`
  BFF adapter and its strict parser.
- Contract choices come from the existing authenticated `projectContracts`
  BFF adapter and its strict parser.
- `apps/web/scripts/dashboard-project-contract-context-switcher.test.mjs`
  records deferred source regressions for the permitted source, active context,
  path preservation, and bilingual labels.
- No persisted or synthetic business records are required for these controls.

## Verification boundary

The regression source has not been run. Include this slice in the coordinated
Web foundation, typecheck, lint, production build, and authenticated Owner,
Consultant, and Contractor browser walkthroughs in both locales. Cover empty,
denied, unavailable, first-page/next-page, route switching, keyboard, and mobile
states. W-01 remains open pending that bulk pass and Owner review.

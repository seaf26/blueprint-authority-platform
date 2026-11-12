# W-05 Site UI acceptance — denied inspection queue state

## Exact acceptance gap

The active Site inspection queue rendered nothing after its contract-scoped read returned either `403` (denied) or `404` (inaccessible). A user opening that active workflow through a permitted-looking deep link therefore received no explanation, while the same screen already showed explicit loading, empty, and service-unavailable states. This was misleading presentation, not evidence that access was available.

## Screen and state

- Screen: Site command center, `#site-inspection-queue` (`/dashboard/site` with a contract scope).
- State: denied or inaccessible Site inspection queue after the queue BFF returns HTTP `403` or `404`.
- Behavior: retain the existing request and authorization behavior; render a neutral access-state card rather than removing the queue. The combined state does not distinguish the two responses or reveal whether the contract or a permission was absent.

## Bilingual copy

| Locale | Title | Detail |
| --- | --- | --- |
| English | Site inspections unavailable under this access | Your current access does not permit viewing this Site inspection queue. |
| Arabic | فحوصات الموقع غير متاحة ضمن هذه الصلاحية | صلاحيتك الحالية لا تسمح بعرض قائمة فحوصات الموقع هذه. |

The status card continues to set `lang` and `dir` from the active locale. No user-entered or technical identifier is added to this state.

## Paths changed

- `apps/web/src/app/(main)/dashboard/site/site-inspection-queue.tsx`
- `apps/web/src/lib/dashboard-locale.ts`
- `apps/web/scripts/site-dashboard-routes.test.mjs`

## Regression and checks

- Added an unrun source regression asserting that HTTP `403` and `404` select the visible `denied` state, that the removed hidden state cannot return, and that both English and Arabic access-state copy exists.
- Tests, lint, typecheck, build, browser walkthrough, and API/authorization verification were not run, per this checkpoint's instruction.
- No browser was used. The authenticated Grade A-D workflow walkthrough remains unavailable on the local Site-locked synthetic contract.
- Completed only scoped source review, `git diff --check`, and `node --check` for the added source-regression file. Bulk functional verification remains deferred.

## Boundaries

This is a presentation-only correction. It does not change Grade A-D policy, payment eligibility, dispute release, authorization or API contracts, or any Site lifecycle decision. W-05 remains in Review; full A/B/C/D, continuous SLA-warning, dispute, linked-reinspection, and authenticated browser acceptance remain open.

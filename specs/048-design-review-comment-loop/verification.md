# Design review comment loop — checkpoint

**Status:** In progress; not ready to mark BA-D07–09 complete or for owner review. The API now supports the core response, exact correction, resolve, dispute, repeat-cycle, and close behavior. Optional markup/meeting references and a usable dashboard comment queue remain open.

## Implemented

- Assigned Owner Technical Reviewer raises a Major/Minor comment on an exact revision included in a received transmittal assigned to them. Project, drawing, discipline, revision, reviewer, and configured Consultant Engineer are snapshotted.
- Assigned Consultant Engineer appends responses in numbered cycles. A correcting revision must be a different, exact private FileVersion for the same project, drawing, discipline, and engineer.
- Resolve requires the latest non-empty response and its exact correcting revision/FileVersion. It requests Owner verification through the internal outbox.
- Assigned Owner reviewer can close a resolved comment or dispute it with an explanation. Dispute requires the Engineer's current reply authority and queues an internal request; repeat response/review cycles retain history without a configured limit.
- Every state change uses current scoped grants and expected record/business versions; state, append-only history, audit, command receipt, and transition outbox event are committed together. Internal notification requests are not delivered.
- API detail reads are project and current Design-discipline scoped and expose no storage locator. Wrong-project, wrong-revision, wrong-actor, stale-version, and changed-command paths are denied.
- OpenAPI/schema/action vocabulary now includes response, dispute, close, and the internal `design.verify-comment` notification action.

## Evidence

| Check | Result |
|---|---|
| Focused comment workflow test | Passed: 1 test, 65 assertions, including full two-cycle lifecycle, exact correction, unauthorized consultant/unassigned reviewer, stale version, replay, internal notification, and cross-project read denial |
| Full API suite | Passed: 151 tests, 830 assertions |
| PHPStan | Passed: 0 errors |
| Pint | Passed |
| `git diff --check` | Passed |
| Focused Design + phase integration contract tests | Passed: 31 tests |
| OpenAPI lint | Passed for 9 documents; one existing health-operation 4xx warning |
| Full contract suite | Passed: 359 tests |
| Contract validation | Passed for foundation, identity/project, all phases, Communications, and the all-five integration fixture |
| OpenAPI lint | Passed for 9 public documents; the root health operation has one existing 4xx-response warning |
| MySQL integration/concurrency | Not run; current API tests use SQLite |

## Remaining before BA-D07–09 can be reviewed as complete

- BA-D07 optional markup and meeting references are not represented by an approved wire/storage contract or implemented here.
- There is no project-scoped Design comment register/queue endpoint or Next.js comment screen; notification requests do not themselves provide a queue UI.
- Provider delivery channels and timing are unresolved; no real delivery has been enabled.
- MySQL locking/concurrency behavior still needs an isolated MySQL integration check.
- The broader Design technical sign-off, CEO decision, freeze, and all-five tender gate remain separate workflow slices.

**Next:** Finish the full contract validation, then define/implement the scoped Design comment queue and Dashboard detail/review actions against the exact API contracts. Keep markup/meeting references explicit gaps until their evidence semantics are settled.

## Current-state correction — 2026-10-28

The preceding “Remaining” and “Next” sections are historical and no longer describe the current checkout. The scoped API list/detail routes are implemented (`ListProjectDesignCommentsController`, `ShowDesignCommentController`), and the Next.js dashboard has a project-scoped comment inbox, detail page, and BFF actions for respond, resolve, close, and dispute. Web behavior/data tests are in `apps/web/scripts/dashboard-data.test.mjs`; API workflow coverage is in `apps/api/tests/Feature/Design/DesignTransmittalTest.php`.

The hosted web job for `34ab1aa` passed the foundation tests, lint, typecheck, and build, which includes the current dashboard data tests. The full MySQL-backed API test job for that same commit was still running at this checkpoint, so this does not yet establish current MySQL verification. The aggregate contract validator also remains review-blocked by accepted evidence pins; those pins were not changed.

Still open: optional markup and meeting references lack an approved evidence contract, notification delivery recipients/channels remain unresolved, and BA-D07–09/story acceptance remains for the end review. Do not use this older checkpoint to claim a complete or owner-accepted Design comment workflow.

## 2026-11-07 — Comment workspace localization implementation checkpoint

Added task spec 134 for English/Arabic localization of the existing project-scoped comment inbox, detail/history, and action UI. The implementation now uses the `ba_locale` cookie, explicit page `lang`/`dir`, localized status/classification/viewer-side labels, bidi-safe identifiers, auto-direction user-authored text, locale-aware dates/numbers, and localized client action messages. The action endpoint, payload, permission-derived action gate, CSRF handling, command IDs, and refresh behavior were preserved by source review. A focused web source regression file was added but not executed.

**Verification status:** Not run by instruction; no tests, lint, typecheck, build, browser walk, diff check, or task status update was performed. Authenticated browser data requires a synthetic issued transmittal with an assigned reviewer and a comment created through the existing workflow; spec 134 documents accounts and private password variable locations without values. This is a UI localization slice only and does not close BA-D07–09 or owner acceptance.

## 2026-11-12 — D-04 mandatory correction traceability coding checkpoint

The response endpoint requires a non-null UUID `correctingRevisionId`; the service and repository carry it as a non-null string and recheck the exact eligible correction before recording. OpenAPI keeps the field required and non-null for new requests and exposes author, correction linkage, and recorded time on each response, with null retained only for historical response projections. The shared `DesignComment` schema now also requires `correctingRevisionId` on every response item and permits historical nulls there; each fixture response carries its own exact correction ID. The existing database column remains nullable so old records stay readable; no backfill, data rewrite, Resolve authority change, or review-policy change was made. API regression sources assert that missing and explicit-null input write no response row and leave comment state/version, audit count, and outbox count unchanged; the successful response asserts its author and nonempty `recordedAt`. The contract source pins item-level schema linkage and each fixture response's exact correction. No tests, contract validator, lint, typecheck, build, database, or browser check was run; those remain in the coordinated bulk pass. D-04 remains open.

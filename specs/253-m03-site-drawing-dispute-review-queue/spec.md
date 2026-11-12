# M-03 — scoped shop-drawing dispute review queue

## Task brief

- **Task:** M-03 / BA-M07 implementation follow-up; read-only Consultant visibility for an already submitted drawing challenge.
- **Base revision:** `5470a1d` on `feature/blueprint-completion`; existing dirty work is preserved.
- **Owned files:** Site drawing repository contract/adapter, review-queue and exact dispute-evidence delivery services/controllers, Site routes and feature regression source, Site OpenAPI queue/stream contracts and route inventory, Web strict adapter/declaration, same-origin queue/preview routes and presentation/locales/regression source, this spec, and the full-completion plan.
- **Required contracts:** current `site.drawing.review` grant and execution appointment; exact active Site Contract and current business version; immutable shop-drawing dispute/review/drawing links; current exact approved Design source; existing Site review-queue OpenAPI response.
- **Required later checks:** focused serialized MySQL feature coverage in `ExecutionAppointmentLookupTest.php` for exact stream bytes, start/completion audit, guessed/cross-contract denial, discipline denial, and revoked permission; focused Web source test `site-contractor-drawing.test.mjs` for strict queue parsing and private no-store stream validation; Site OpenAPI/route/contract validation; Web lint/typecheck/build; and authenticated Consultant EN/AR browser walkthrough. These remain deferred to the coordinated bulk verification.
- **Next dependency:** bulk verification and independent review. No dispute adjudication/outcome semantics are defined by this read-only slice.

## Intent

Let an already authorized Consultant drawing reviewer see the Contractor's immutable challenge reason beside its exact rejected drawing/review context. This closes the read-visibility gap between Contractor dispute submission and the existing Consultant review workspace.

## Scope and boundaries

- Add a read-only `submittedDisputes` projection to the existing Contract-scoped Consultant drawing review queue.
- Reuse current active execution appointment, `site.drawing.review` permission, exact Contract scope, discipline, project, awarded-Contractor company, and current Contract business version checks. Revalidate the immutable negative review and original drawing relationship from MySQL on every read.
- Return only dispute/drawing/review references, exact validated FileVersion IDs pinned in the immutable dispute, negative decision, discipline, drawing number/title, reason, status, and server timestamp. Do not include storage metadata, identity details, unpinned versions, or financial data.
- Provide bounded in-page previews through an audited private byte stream. Every stream must recheck current Consultant authority and prove the requested FileVersion is both pinned to the exact submitted dispute and from the exact same drawing series.
- Localize the read-only queue section in English and Arabic and preserve empty, loading, inaccessible, and unavailable states.
- Keep the dispute status `submitted`. Do not add adjudication commands, outcomes, deadlines, notifications, penalties, drawing-state changes, field-work release, or payment effects. Those require separate approved domain rules.

## Acceptance

1. A current appointed Consultant reviewer with current Contract/discipline review authority sees only current submitted disputes for negative reviews under the exact active Contract and awarded Contractor.
2. Revoked, stale, wrong-company, wrong-contract, non-negative, mismatched-review, or out-of-discipline records are omitted or concealed; current grants are checked for the actual negative record state.
3. The projection exposes only validated FileVersion IDs pinned to the immutable dispute; stream access rejects guessed, stale, wrong-dispute, wrong-series, wrong-company, or revoked-authority requests. No storage data, financial fields, or adjudicated outcome is exposed; the Contractor submission remains immutable and unchanged.
4. The EN/AR Consultant workspace clearly labels these items as submitted and read-only and previews supported evidence in-page.
5. API and Web regression sources cover allowed projection, exact scope, private byte streaming, completed-delivery audit, guessed/cross-contract denial, revocation, strict response parsing, and bilingual presentation. Execute them only in the coordinated bulk verification pass.

## Verification state

The read-only reason projection and exact dispute-pinned evidence preview are implemented in the 2026-11-11 coding batch. The stream rechecks the current Consultant grant and execution appointment, exact current negative review and Contract, same drawing-series FileVersion ownership, and immutable dispute evidence refs; delivery start/completion is audited and bytes are no-store. API/Web regression sources are added. No test, lint, typecheck, contract validator, migration, or browser check has run for this change. M-03 remains open pending bulk verification, independent review, and Owner acceptance.

The Site review queue receives the current project timezone and formats dispute receipt timestamps through the shared EN/AR project-date formatter. Its local TypeScript model now explicitly includes the exact `evidenceFileVersionIds` consumed by the preview list. Source regression coverage asserts timezone propagation, formatter use, and the evidence field; execution remains deferred.

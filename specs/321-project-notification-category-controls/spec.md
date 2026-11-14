# PL-16 / W-01 Project notification category controls

## Scope

Add category filtering and user-controlled hidden categories to the existing project notification panel. The fixed mapping is Design (`design-transmittal-review-assigned`, `design-concept-approved`, `design-concept-returned-for-revision`, `design-revision-ceo-approved`, `design-revision-ceo-rejected`, and the three `design-comment-*` codes); Contract (`contract-programme-approved`, `contract-programme-returned`); Payments (the five supported `payment-ipc-*` codes); and Tender (`tender-bid-deadline-extended`, `tender-addendum-issued`, `tender-clarification-answered`, `tender-prequalification-decision-recorded`, and `tender-evaluation-committee-assigned`). Inbox validation remains the authority for supported codes and exact targets; unknown codes continue to be rejected.

## Behavior

- First render uses All categories and shows every category. After hydration, preferences load from `localStorage` under `blueprint:project-notifications:v1:{projectId}`. Only the selected filter and hidden category names are stored; notice content and IDs are never persisted.
- Storage read, parse, and write failures leave the inbox usable. Preferences affect only local rendering. Hiding and filtering never call a server mutation, alter authorization, or mark notices read.
- The unread total counts every validated item supplied to this panel (including any existing allowed-code scope). Mark all read continues to use the existing project-scoped API command for every project notice, including filtered or hidden categories.
- Controls are labeled and keyboard accessible. Visible controls, category names, count, scope note, and filtered empty state are localized in English and Arabic. The panel sets the matching `lang` and `dir` and uses logical alignment.

## Boundaries and deferred verification

No API, event contract, decoder, EventSource/revocation behavior, server authorization, or read-command semantics change. Source regression assertions were added. Verification is deferred by instruction: do not run tests, lint, typecheck, build, or browser walkthrough. Run only `git diff --check` and, if needed, a repository-local TSX syntax parse.

## Follow-up — current Tender notices in category coverage

The fixed Tender category mapping also includes the prequalification-decision and committee-assignment notice codes added after the original category-control slice. `project-notification-read-controls.test.mjs` pins both codes to the Tender category. The shared panel already had this mapping and fixed localized copy; no runtime behavior changed. Regression execution remains deferred to the coordinated bulk pass.

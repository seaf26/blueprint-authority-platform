# F-01/F-02/W-05 shared payment claim unsaved-work protection

## Purpose

Keep Contractor quantity-claim drafts and Quantity Surveyor certification work from being lost through dashboard navigation while consolidating each page's navigation confirmation into the shared guard.

## Behavior

- Contractor quantity edits register a dirty key scoped to the selected Contract work item. Switching work items keeps prior dirty keys until each draft is successfully saved, discarded, or submitted.
- QS measured/certified quantities, reduction reasons, and evidence uploads register a dirty key for the exact claim. A confirmed/replayed certification clears only that claim key.
- Browser exit, same-origin dashboard links, and Back/Forward navigation use one shared confirmation per rendered dashboard page. Cancelling preserves the current forms and route; confirming clears registered markers before navigation.
- Confirmed/replayed mutations clear only their own drafts. Conflict, rejection, transport failure, and unconfirmed outcomes retain dirty state and the existing command retry identity.
- Mutation controls are disabled while a Contractor save/discard/submit or a QS certification is running, preventing new edits from being erased by a successful response.
- English and Arabic both show an in-page unsaved-work state and localized navigation confirmation.

## Boundaries

This is a Web-only loss-prevention change. It changes no API contracts, permissions, accepted quantities, certification decisions, evidence ownership, or payment status.

## Deferred regression sources

- `apps/web/scripts/payment-claim-quantity.test.mjs` covers Contractor shared-guard registration, per-work-item dirty tracking, successful cleanup, and bilingual status.
- `apps/web/scripts/payment-qs-certification.test.mjs` covers QS shared-guard registration, per-claim tracking, success-only cleanup, and no component-owned duplicate listeners.
- Bulk browser review must cover multiple dirty forms on one page, cancel and confirm for links and history, browser exit, command failure/conflict preservation, successful retries, keyboard operation, and both locales.

No tests, lint, typecheck, build, or browser walkthrough were run during this coding batch. F-01/F-02/W-05 remain open pending bulk verification, independent review, and owner acceptance.

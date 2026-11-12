# D-03 — Current authorization for Design transmittal commands

**Task:** Preserve current Design transmittal authorization throughout the create-draft, issue, and Owner receipt command transactions.

**Authority:** [transmittal issue](../044-design-transmittal-issue/brief.md), [Owner receipt](../045-design-transmittal-receipt/brief.md), [receipt dashboard](../046-design-receipt-dashboard/brief.md), the Design OpenAPI contract, and current `CurrentCustomerAuthority` / `CurrentActionExecutionGuard` behavior.

## Scope and acceptance

1. A Consultant Document Controller may create or issue a transmittal only while the same current customer account and company retain the existing `design.transmittal.issue` grant, Consultant Document Controller role, active Design appointment, Design phase, and applicable discipline scope.
2. An Owner Document Controller may record receipt only while the same current Owner account/company retain the existing `design.transmittal.receive` grant and Owner Document Controller role.
3. Each transactional mutation revalidates that existing workflow authority before reading an idempotency receipt or writing any transmittal, receipt, assignment, audit, outbox, or command record.
4. Known command replay remains available only to an actor who still holds the current authority required for that command. A changed command ID remains a conflict only after current authority passes.
5. The existing upload callback remains unchanged: it already invokes its current-authorization callback before upload/attachment effects.

## Current behavior and proven gap

The issue and receipt methods perform their full workflow checks before the generic action guard. Draft creation previously attempted the same precheck with an empty discipline selector, which cannot prove a grant scoped to the selected Design discipline. `CurrentActionExecutionGuard` reloads grants immediately before its callback, but that generic guard receives the action, actor, project/company scope, and command ID, not the workflow-specific role, Design appointment, or Design-discipline selectors.

Inside the create-draft, issue, and receipt transactions, the code previously looked up an idempotency receipt before it verified the complete current workflow authority. A valid grant may be revoked between the outer precheck and the action guard while a different generic action grant remains. The generic guard can then admit the callback without proving the required role/appointment/discipline facts. Draft creation now resolves the exact selected revisions first, then performs its complete current check before the receipt lookup. Reordering the existing checks closes that race without introducing a new authority model.

## Dependencies and owned files

- `DesignTransmittalService`, `CurrentCustomerAuthority`, `CurrentActionExecutionGuard`, Design transmittal repository and current project reference.
- Existing Design Transmittal feature fixture: synthetic Consultant Document Controller, Owner Document Controller, Owner Technical Reviewer, consultant Design appointment, exact revision evidence, and issued-transmittal helpers.
- Existing guarded local Design preview seeder and login role map are only referenced for later browser walkthroughs; no local seed, account, or credential change belongs to this slice.

Owned files:

- `specs/168-d03-current-transmittal-authorization/spec.md`
- `apps/api/app/Modules/Design/Services/DesignTransmittalService.php`
- `apps/api/tests/Feature/Design/DesignTransmittalTest.php`

## Explicit boundaries and unresolved decisions

- Do not add or change appointments, discipline assignment/freeze, sign-off, approval, decision history, export, review SLA/calendar, notification delivery, or file/viewer rules.
- Do not change command schemas, API routes, OpenAPI, business versions, transmittal numbering, idempotency fingerprints, or separation-of-duties rules.
- Reviewer aggregation, actual delivery, review clocks, and any signature behavior remain unresolved/out of scope.

## Deferred verification

Per the batch instruction, do **not** run tests, database seeds, lint, PHPStan, type checks, builds, browser walkthroughs, contract validation, or diff checks. The later bulk pass must run the focused Design Transmittal lifecycle suite against its disposable MySQL setup, the added revocation/replay regression, the full API/static/contract suite, and authenticated English/Arabic walkthroughs using the existing synthetic roles.

This task stays open pending bulk verification and Owner review.

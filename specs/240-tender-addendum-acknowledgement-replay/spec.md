# Tender addendum acknowledgement replay integrity

## Goal

An exact Contractor retry of an issued addendum acknowledgement returns its original receipt only when the immutable acknowledgement, audit record, and transactional outbox event still agree.

## Scope and authority

- Applies to `TenderAddendumService::acknowledge` for one current qualified Contractor company and its current `contractor-estimator` permission.
- Preserve the current addendum number/version, package business version, acknowledgement deadline, company snapshot, and idempotency fingerprint rules.
- Clarification responses remain visible to their requester and appointed Project Director. A shared-scope change becomes available to other bidders only through an Owner-published numbered addendum.
- Do not return prices, financial-envelope data, or any opening/evaluation capability.

## Acceptance

- The persisted acknowledgement binds exact Tender, Project, recipient company, actor, addendum ID/number/version, package business version, command ID/fingerprint, and server acknowledgement time.
- Exactly one matching `tender.addendum.acknowledge` audit and one matching `workflow.transition.committed` outbox event must reference the same acknowledgement, actor, role, scope, command, result, and time. Audit metadata records `command_id`, and replay validates it against the retried command.
- A matching retry returns the original receipt only after current account, Contractor qualification/document access, addendum scope, and permission checks still pass.
- Contractor addendum reads, changed-file access, acknowledgements, and bid-submission gates use the addendum's immutable issue-time recipient snapshot; a registered bidder outside that snapshot cannot read or acknowledge it and is not subject to its acknowledgement gate.
- Reads and gates count an acknowledgement only when its Tender, Project, company, addendum business version, and immutable recipient snapshot package business version match. A mismatched acknowledgement or recipient row without a historical package version fails closed.
- A sealed-bid submission blocked by missing acknowledgements returns the issue numbers and sorted IDs from that bidder company's recipient snapshot.
- The acknowledgement binds the exact addendum and package business versions read for that company; source history remains immutable and retryable only for the identical command.
- Missing, duplicated, malformed, or mismatched source history returns retry conflict and creates no acknowledgement, audit, or event.
- Changed command payload/actor continues to return retry conflict; stale first-time commands continue to follow existing version checks.
- Audit/event/database timestamp comparisons use the precision retained by the persisted timestamp columns.

## Verification status

- API regression sources: `TenderAddendumBidRevisionTest::test_addendum_acknowledgement_retry_requires_its_exact_audit_and_outbox_sources` covers audit command mismatch and missing outbox history, alongside `TenderIssuedDocumentsReadTest` addendum audience/version cases.
- Source implementation and regression are present; tests, MySQL lifecycle, contract validation, and independent review remain pending the coordinated bulk pass. No Tender task is marked Done.

## T-03 implementation checkpoint — 2026-11-11

- **Brief:** enforce exact issued addendum audience and version scope across Contractor reads, changed-file downloads, acknowledgement commands, bid submission, and status projection; preserve requester-specific clarification responses unless the Owner issues shared scope in a numbered addendum.
- **Owned files:** Tender addendum repository contract/implementation, acknowledgement and sealed-bid services/controller, Tender status repository, the Tender preview seeder's deterministic recipient row, Tender-specific migration and regression sources, Tender OpenAPI phase, and this spec. No route registration was required. The migration adds the immutable recipient's issue-time package version as nullable and leaves historical rows unset.
- **Authority:** live T-03 task and BA-T06/07/08 acceptance criteria; Tender module rules; `contracts/openapi/phases/tender.yaml`; existing immutable `tender_addendum_recipients` and `tender_addendum_acknowledgements` contracts.
- **Environment:** dirty `feature/blueprint-completion` worktree. Existing unrelated edits, including `tmp/`, were preserved.
- **Checks:** explicitly deferred by the task. No tests, OpenAPI validation, lint, static analysis, typecheck, build, or browser walkthrough were run.
- **Next dependency:** coordinated verification and independent review. T-03 remains In progress; no Notion state or story status was changed.

## Exact-version stale-command regression brief — 2026-11-13

- **Task ID:** BA-T08 / T-03 exact-version acknowledgement command guard.
- **Owned files:** this spec and `apps/api/tests/Feature/Tender/TenderAddendumBidRevisionTest.php`. Runtime implementation remains in `TenderAddendumService::acknowledge` and is changed only if the regression demonstrates a source gap.
- **Contract boundary:** accept an acknowledgement only for the addendum business version and immutable recipient package business version supplied by the qualified Contractor; stale versions return the existing conflict outcome and write no acknowledgement, audit, or outbox event. Preserve current company snapshot, permission, deadline, idempotency, and transactional boundaries.
- **Deferred checks:** no tests, MySQL, Pint, PHPStan, OpenAPI/schema validation, lint, typecheck, build, browser, or contract commands in this coding batch.
- **Base revision:** `62fa3591846214c4e7dea5d14e286b37e3c54722` (`dev`). Preserve the existing untracked `tmp/` directory.
- **Next dependency:** coordinated Tender/API/MySQL bulk verification and independent review; T-03 remains open until acceptance evidence and owner review.
- **Coding result:** the existing service already rejects a first-time acknowledgement when either supplied version differs from the addendum and recipient snapshot. Added a regression source asserting both stale-version cases return the existing `stale` outcome and persist no acknowledgement, audit, or outbox event. No executable checks were run.

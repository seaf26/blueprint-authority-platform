# T-03 package and addendum acknowledgement checkpoint

- **Task:** T-03 — controlled downloads, clarification replies, and numbered addenda.
- **Revision:** `5470a1ddabdfa7f816a6e1d375bc1f9bcc1df6c3` on `feature/blueprint-completion`, with the existing dirty worktree preserved.
- **Status:** implementation checkpoint only. T-03 remains open; this does not claim task completion.
- **Authority:** current Notion T-03 Done criterion: qualified bidders access only issued files, scope changes become versioned addenda, and required acknowledgements gate submission. Current local addendum spec `specs/160-tender-owner-addendum-supersession/spec.md` keeps any supersession write rule decision-gated.

## Changed paths

- `apps/web/src/app/(main)/dashboard/tenders/[tenderId]/documents/tender-document-actions.tsx`
- `apps/web/scripts/tender-addendum-ui.test.mjs`
- `docs/superpowers/plans/2026-11-08-tender-addendum-acknowledgement-report.md`

## Existing behavior and verified gap

The API already validates the current package record version, package business version, and exact addendum business version before accepting an acknowledgement. A successful acknowledgement is appended with the addendum and package versions, audit record, and outbox event in the transaction. The published addendum stores exact changed FileVersion IDs, and the issued-document projection reports per-company acknowledgement state. Bid submission and revision paths check required acknowledgements. Clarification responses marked `scope_change_pending` remain in the Owner addendum queue until the authorized Owner publishes an addendum; the read query excludes responses already covered by an issued addendum.

The Contractor UI already sends the package business version and selected addendum version, but it hardcoded `expected_concurrency_version: 1`. The API compares that field against the current package `record_version`, so the UI could submit a stale command after the package record advanced despite having the current record version in its issued-documents model.

## Implementation

The acknowledgement command now sends `packageData.packageRecordVersion`, alongside `packageData.packageBusinessVersion` and the selected addendum's exact business version. This preserves the API's current conflict and authorization behavior. A focused source regression asserts all three version bindings and rejects the hardcoded record version. The active Tender registrations and addenda pages now source their metadata title and description from the existing EN/AR locale dictionary; registration, acknowledgement, addendum, and route behavior are unchanged.

## Coverage added and checks

- Added regression coverage for current package record version, package business version, and selected addendum version binding.
- **Tests were not run**, as requested; the coordinated bulk pass remains deferred.
- `git diff --check` across the full dirty worktree reports a pre-existing whitespace issue at `specs/008-site-contracts/verification.md:614`. The changed component passed a path-scoped `git diff --check`.
- `node --check apps/web/scripts/tender-addendum-ui.test.mjs` passed.
- TSX transpile syntax check from `apps/web` passed. No test suite was invoked.

## Remaining limits

This checkpoint does not establish full T-03 acceptance. Full API/web bulk verification and an authenticated bilingual bidder walkthrough remain deferred. Addendum supersession persistence remains explicitly decision-gated. Owner review and the linked BA-T06/BA-T07/BA-T08 acceptance are outstanding. No email was sent; no financial opening, ranking, recommendation, award, or LOA path was enabled.

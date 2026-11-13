# Site team change decision notifications

## Goal

Notify the Contractor Site Manager who submitted a proposed Site team addition or replacement after an authorized Consultant records an approval or rejection.

## Behavior

- Persist the notification in the same transaction as the immutable Consultant review, request-state update, audit record, and workflow outbox event.
- Emit the existing `communications.in-app.requested` v1 intent in that transaction. Its logical source key matches the review transition event, so immediate persistence and later internal materialization deduplicate to one notification. The materializer rechecks current Contract, account, role, permission, submitter, source version, and decision; it performs no email/provider delivery.
- Send the notice only to `submitted_by_customer_account_id` from that exact change request.
- Use the existing notification categories: `approved` for approval and `returned` for rejection. Use fixed, localized notice codes; do not expose the Consultant's free-text reason in notification content.
- Link to the exact team-change card under `/dashboard/projects/{projectId}/contracts/{contractId}/team#site-team-change-{changeId}`.
- Because the team queue loads asynchronously, resolve the fragment after the scoped queue is ready, then scroll to and focus that exact card once. If a rerender cancels the scheduled animation frame before it runs, leave the target eligible for the next effect run; mark it handled only after focus executes.
- Retain the exact change request team version in the notification source tuple. On read, require matching project, contract, awarded company, submitter, current review decision/version, category, notice code, permission, and target path.
- Require the recipient's current `site.team.change.request` grant with Contractor Site Manager role. Hide the notice after authority is revoked or source facts no longer match.
- Dedupe retries by the immutable review event and recipient. A review retry must not create a second notification.
- Accept only the exact team-card URL in both API and Web target validators. Localize the notice in English and Arabic.

## Boundaries

- No email, external delivery, new permission, new workflow route, or change to team approval/commencement behavior.
- A notification is not evidence that the proposed member may commence work; the existing approval and commencement gates remain authoritative.

## Acceptance evidence

- Deferred API regression source asserts approval and rejection recipient/category/source/code/target, validates the typed in-app intent and exact submitter, proves a misdirected intent is suppressed, and checks that both review retries and relay materialization do not duplicate the stored notice.
- Deferred Web regression source asserts the exact UUID team-card path is accepted while wrong fragments and path suffixes are rejected.
- Deferred Web regression source asserts a canceled pre-focus animation frame leaves the fragment eligible for retry and a completed focus marks the target handled once.
- Deferred authenticated walkthrough confirms a Contractor sees their own decision notice in English and Arabic, opens the matching card, and cannot see another submitter's notice.
- Bulk API/MySQL, OpenAPI, Web lint/typecheck/build, and browser checks remain pending; this specification does not close PL-16 or W-05.

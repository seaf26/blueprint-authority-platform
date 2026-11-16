# F-08 Owner IPC dispute and RE re-review

## Scope

This workflow covers only BA-F08 AC3: an authorized Owner can dispute an RE-certified IPC with a written reason and route that reason to the Resident Engineer. It does not approve the IPC, calculate value/deductions, determine payment eligibility, or initiate payment.

## Accepted behavior

1. The Owner command is permitted only to the current scoped Owner CEO or Owner Finance actor for the exact active Contract, distinct from the submitting Contractor, QS actor, and Resident Engineer.
2. The command pins the current IPC business/concurrency version and the exact QS decision and RE certification. It requires a trimmed written reason (5–4,000 characters), an idempotency key, and current Contract handover availability.
3. The service records an immutable dispute, command receipt, audit entry, and outbox event in one transaction. Duplicate identical commands replay their original result; changed input under the same command ID conflicts.
4. The RE queue shows every unresolved dispute for the current Contract and exact current IPC/QS/RE versions. Pages are bounded to 100 records and continue through an opaque keyset cursor ordered by `(disputed_at, id)`; the UI must expose a clear load-more action and never silently truncate the queue. It uses the existing contract-scoped `payments.ipc.re-certify` authority and effective Execution appointment; the Contractor submitter, QS actor, and disputing Owner cannot respond.
5. Only the same appointed RE account recorded as the actor on the pinned certification can record its written response (5–4,000 trimmed characters) against the exact source versions. A different RE with an otherwise valid appointment and grant is denied. Response, command receipt, audit, and outbox event are immutable and committed together. The response records that the source was re-reviewed; it does not alter certified quantity or create a new certification.
6. While the latest dispute is unresolved, the Owner queue excludes the claim and the Owner instruction command returns a conflict. After an RE response, the claim returns to the Owner queue and the Owner can read the linked dispute and response history.
7. The workflow stores and projects no monetary values, net amount, deductions, due dates, bank data, payment state, or transfer control. Any existing payment state remains unchanged.
8. Current identity/grants, active Contract, current handover, and exact source versions are rechecked on every read and command. Reads are private/no-store and limited to the current contract scope.

## Deliberate boundary

An RE response is a reasoned re-review record, not an implicit quantity revision or Owner adjudication. If the RE response changes a QS/RE certification, use the existing immutable certification lifecycle and exact-source rules; this slice does not invent a revised-certification transition. If the Owner remains unsatisfied, another dispute can be recorded against the still-current source after the preceding dispute has a response.

## Implementation state

API migration, repository methods, scoped services/controllers/routes, Owner and RE dashboard presentation, EN/AR strings, OpenAPI, route inventory, and regression sources have been added in the current dirty feature worktree. The regression and contract checks have not been executed yet. F-08 AC3 remains **in progress / unverified** until the coordinated bulk pass and independent review confirm the complete lifecycle.

### RE queue progressive disclosure — 2026-11-10

The pending RE re-review queue presents each dispute in a keyboard-operable native disclosure. The first dispute opens by default; summaries retain the exact claim reference/version and project-localized dispute time. Expansion state survives queue refreshes, and a collapsed response form remains mounted so entered text is preserved. Owner and RE written-reason fields use multiline textareas sized for the accepted 4,000-character limit. The EN/AR summary label is localized, keyboard focus is visible, and the chevron respects reduced-motion preferences. No API, dispute, command, or payment behavior changed. A source regression was added; verification remains deferred to the coordinated bulk pass.

### Unsaved dispute and instruction drafts — 2026-11-11

The Owner payment-instruction queue marks amount, currency, payable evidence selection, and dispute reason as unsaved. The RE response queue marks each written response as unsaved. Variation Order proposal/revision/decision forms also use the shared guard. A single shared navigation hook coordinates all mounted payment forms so browser exit, same-origin dashboard navigation, and Back/Forward display one confirmation even when multiple queues are dirty. Inputs lock while commands are in flight. A confirmed/replayed command clears the affected queue item's drafts. Unconfirmed transport and non-conflict failures retain fields and retry identity; explicit conflicts retain the fields but discard the stale command ID. Uploading payable evidence alone does not clear the Owner instruction draft. Warning and confirmation text is localized in English and Arabic. API and payment effects remain unchanged. Deferred source regressions were added; no executable checks or browser walkthroughs have run.

### RE dispute queue keyset pagination — 2026-11-16

The RE queue now returns a maximum of 100 disputes and an authenticated encrypted continuation cursor when additional current disputes remain. Continuation uses the stable `(disputed_at, id)` order and retains the existing exact Contract, IPC, QS, RE, appointment, and actor-exclusion filters. The same-origin dashboard route and BFF validate and forward the cursor; the bilingual queue appends later pages with duplicate protection and a retryable load-more error state. No dispute, certification, payment, or eligibility behavior changes. Source regression and OpenAPI coverage were added; execution remains deferred to the coordinated API/MySQL and EN/AR browser pass. F-08 remains open.

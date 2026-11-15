# F-04 bounded variation-order API slice

## Implemented proposal and decision lifecycle

The Payments API now records a Contractor Site Manager or currently appointed
Resident Engineer proposal against the exact current Contract business version
and an existing Contract work-item ID. Proposal versions record origin, reason,
changed scope, entered estimated value and currency, entered time impact, and
submitted evidence FileVersion IDs. The estimate, currency, time impact, and
evidence IDs are preserved as proposer-supplied facts; this API does not
calculate value or validate/deliver private evidence bytes.

Only the original authorized proposer may create a new immutable proposal
version. The Resident Engineer scope decision and Owner CEO value decision are
separate immutable records bound to the same exact proposal version and current
Contract version. Either role may approve or reject once per proposal version.
Commands use caller-generated command IDs for exact idempotent replay; each
committed proposal/revision/decision writes an audit row and outbox event in the
same transaction. Revision replay checks the actor's current identity, proposer
grant, and Contract scope, then returns the recorded result before applying
first-execution version checks. A revoked proposer cannot use a receipt to
recover a result. Current Contract and work-item sources are re-resolved for a
new revision.

The current projection never reaches `Approved`. After both decisions approve,
the state is `approvals-recorded-work-start-unverified`. No authoritative
changed-work start source exists, so the API cannot prove that approval
preceded work. Revisions are unavailable after both approvals. The API exposes
no IPC inclusion/consumption, payment eligibility, calculation, signed-term
mutation, award, or transfer behavior. IPC still accepts only the existing
accepted Site-quantity sources.

Authorized Contract history retains variation orders pinned to earlier
Contract business versions. It continues to show their immutable proposal and
decision versions, while the UI withholds decision and revision actions for a
proposal whose Contract version is no longer current.

## Exact API surface

- `GET /api/v1/contracts/{contractId}/variation-orders`
- `POST /api/v1/contracts/{contractId}/variation-orders`
- `POST /api/v1/contracts/{contractId}/variation-orders/{variationOrderId}/commands:revise`
- `POST /api/v1/contracts/{contractId}/variation-orders/{variationOrderId}/commands:re-scope`
- `POST /api/v1/contracts/{contractId}/variation-orders/{variationOrderId}/commands:owner-value`

Contracts are in `contracts/openapi/phases/payments-closeout.yaml` and
`contracts/schemas/variation-order-lifecycle.schema.json`. The route inventory
is `contracts/fixtures/api-route-inventory.fixture.json`. Synthetic example
facts and the required gated result are in
`contracts/fixtures/variation-order-lifecycle.fixture.json`.

## Remaining F-04 boundary

This is a bounded partial implementation, not F-04 completion. Before the
aggregate may become `Approved`, an authoritative source must define and record
when changed work starts and the timing comparison against both decisions.
Before evidence can be treated as verified evidence or previewed, an exact
upload/ownership contract must bind those IDs to the proposal version. Before
an approved variation can enter an IPC, Payments needs an explicit inclusion
and once-only consumption contract for accepted IR quantities and VO value,
including the currently unsettled BOQ/rate/formula, rounding, and payment
rules. Until then those dependent operations remain unavailable.

## Regression and verification state

The authorized variation-order history now includes a minimal list of current,
exact-version Contract work items (`id`, `itemCode`, `description`) for the
proposal form. The UI selects by code and description instead of asking users
to paste an opaque UUID. The projection omits quantities, rates, and other
commercial values; it uses the existing scoped Contract read and version-pinned
work-item reader. A missing/empty source list disables proposal submission.
The API schema, Web decoder, English/Arabic labels, and regression sources are
aligned. Tests, validators, lint, typecheck, and build remain deferred to the
coordinated bulk pass; this UI improvement does not close F-04.
During a revision, the selected work item is disabled and the form explains
that revisions remain linked to the original item, matching the API's
immutable work-item pin.

`CertifyIpcQuantityTest::test_variation_proposal_and_separate_approvals_remain_outside_ipc_until_work_start_source_exists`
is added as a synthetic API regression source. It covers proposal creation and
retry, revision and exact revision replay, denial of replay after grant
revocation, distinct RE/Owner approvals on the same version, and exact retries
of proposal and both decisions after the Contract version advances. It also
covers the gated combined state, retained history after the Contract advances,
and absence of IPC/payment effects. The Web source regression covers bilingual
copy and hides actions on historical Contract versions. Neither regression has
been run.

Decision-command replay uses HTTP 202 just like a new decision commit; the Web
adapter therefore classifies the result from the API's explicit `outcome`
field rather than the HTTP status. A deferred Web source assertion covers this
mapping.

The Web Variation Order workspace marks proposal/revision fields and each
role-specific decision rationale/outcome as dirty. It warns before browser exit
same-origin dashboard navigation, and browser Back/Forward. Confirmed
navigation clears the guard and proceeds; cancelled navigation returns to the
current history entry and preserves inputs. External links and
new-tab/download links are unaffected. Cancelling revision edit asks before
discarding changed fields. A command clears its dirty state only after the API
returns a recognized committed or replayed result; failures, conflicts, and
ambiguous outcomes preserve values and retry identity. This is
presentation-only and does not alter API or workflow rules.
No migration, API test, lint, static analysis, OpenAPI/route validator, or other
check was run for this coding slice, per owner direction to defer checks to the
coordinated bulk pass. F-04 remains open.

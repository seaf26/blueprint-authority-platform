# F-02 quantity review provenance verification — 2026-11-08

## Independent review result

Reviewed the current worktree paths independently. The F-02 queue slice carries each immutable Payments claim line's accepted Site quantity ID, Site business version, accepted quantity snapshot, submitted quantity, unit, and Grade B condition snapshot through both QS and RE queue projections.

The repository reads these values from immutable `payment_ipc_claim_lines`; services project the ID/version as an `accepted-quantity` reference. The web decoders require a valid reference and canonical accepted quantity, preserve both fields in typed results, and retain the existing fail-closed validation for malformed Grade B conditions. Both QS and RE screens now render the full accepted quantity ID and version, accepted quantity, submitted/claimed quantity, and Grade B condition. New labels are present in English and Arabic.

## Contract and fixture review

- `contracts/openapi/phases/payments-closeout.yaml` defines `PendingQsIpcClaimLine` with required `acceptedQuantityRef` and `acceptedQuantity`, and both queue operation descriptions describe those immutable facts. `PendingReIpcClaimLine` references the same line schema.
- `contracts/schemas/payments-closeout-contracts.schema.json` and `contracts/fixtures/payments-closeout.fixture.json` model the scenario/transition contract, not a pending queue response. No queue response shape is defined there, so this projection change does not require edits to those files.
- API feature assertions and BFF fixtures cover exact ID/version/quantity round-trip and Grade B condition retention in the synthetic response shape. The tests were inspected but not executed.

## Scope and acceptance gates

Diff review found no added BOQ price, money amount, commercial rate, payment eligibility rule, certification authority, discrepancy tolerance, or payment action. Existing role/grant/appointment checks, tenant and contract scoping, actor separation, immutable claim/decision history, and outbox behavior were not changed by this projection slice.

The checkpoint report correctly leaves BOQ/site-measurement/prior-certified-line comparison, discrepancy rules, dispute authority, and the wider QS/dispute/RE acceptance sequence unresolved. F-02 remains unverified/incomplete; this review does not change Notion status.

## Paths in the reviewed slice

- API: Payments repository interface/Eloquent reader and QS/RE queue services.
- Shared API contract: `contracts/openapi/phases/payments-closeout.yaml`.
- Web: `dashboard-data.mjs`, its type declaration, English/Arabic payment locale dictionary, QS/RE queue components.
- Synthetic regressions and source assertions: `CertifyIpcQuantityTest.php`, `dashboard-data.test.mjs`, and QS/RE certification queue scripts. The source assertions check rendered accepted reference ID, business version, accepted quantity, bidi isolation, and bilingual labels.
- Implementation checkpoint: `2026-11-08-f02-quantity-review-report.md`.

## Verification commands and results

- PHP syntax: `php -l` on the Payments repository interface, Eloquent repository, QS and RE queue services, and `CertifyIpcQuantityTest.php` — passed.
- Node syntax: `node --check` on `dashboard-data.mjs`, `dashboard-data.test.mjs`, `payment-qs-certification.test.mjs`, and `payment-re-certification.test.mjs` — passed.
- Format parse: Ruby YAML parse of the OpenAPI phase and Node JSON parse of the payments schema and fixture — passed.
- Scoped `git diff --check` across tracked F-02 API, contract, and web paths, plus `git diff --no-index --check` for both new reports — passed.
- Tests, database commands, builds, browser checks, and contract validators were not run, per instruction.

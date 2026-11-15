# Payment Variation Order decision notices

**Status:** implementation source added; executable verification deferred to the coordinated bulk pass.

## Brief

Notify the original Variation Order proposal author in the project inbox when
the Resident Engineer records the scope decision or the Owner CEO records the
value decision. Use the immutable decision and its committed transition event
as the source. Email remains disabled.

## Behavior

- Each committed `re-scope` or `owner-value` decision creates one notice in
  the same database transaction as its decision, audit record, command receipt,
  and outbox event.
- The recipient is exactly `created_by_customer_account_id` for that
  Variation Order. A decision retry reuses its existing command receipt and
  does not create another notice.
- On every inbox read, the resolver verifies the exact immutable decision,
  decision role/outcome, Variation Order and Contract/project relationship,
  transition event, source/result reference, command causation, actor identity,
  and current recipient account and scoped `contract.read` grant.
- The fixed target is the project's Contract Payments page at the exact
  `#variation-order-{variationOrderId}` history card. The target card is
  keyboard focusable and supports delayed fragment resolution.
- English and Arabic messages disclose only that a decision was recorded;
  they omit rationale, estimated value, and financial-file information.

## Boundaries

This notice does not decide whether the Variation Order is accepted, eligible
for IPC, payable, or legally effective. It creates no new authority or workflow
transition, sends no email, and does not reveal the decision rationale or
submitted estimate. A missing, malformed, mismatched, revoked, or inactive
source/recipient suppresses the notice.

## Acceptance evidence

- [ ] Isolated-MySQL lifecycle test records one notice for each exact decision
      and original proposer, with no duplicate notice on exact retries.
- [ ] Wrong event, cause, decision source, project, or recipient cannot
      resolve or expose a notice.
- [ ] Revoked `contract.read` or inactive proposer suppresses the notice from
      list/open/stream projections.
- [ ] API notification code and target match the same project and exact
      Variation Order; BFF and live-stream validators reject malformed targets.
- [ ] English/Arabic inbox copy and keyboard focus navigate to the exact card.
- [ ] The Design OpenAPI `ProjectNotification` code enum, general target
      allowlist, and per-code constraint include the exact project/Contract
      Payments route and `#variation-order-{variationOrderId}` fragment.
- [ ] The shared pure Web target validator requires the exact notification
      code and ID, matching project ID, and canonical project/Contract/
      Variation Order path; inbox parsing and detail-open BFF use the same
      validator, and malformed or suffixed paths are rejected.
- [ ] The exported declaration exposes the validator, and source regressions
      cover positive, wrong-project, wrong-code, wrong-item-ID, malformed, and
      suffixed target cases.
- [ ] Bulk API/MySQL, Web, contracts and authenticated browser verification
      passes; independent and owner review accept the exact result.

The OpenAPI/schema and source-regression correction is source-only. Executable
tests, OpenAPI validation, and the other listed checks remain deferred to the
coordinated bulk pass. F-04, PL-16, and W-05 remain open pending the listed
verification and review.

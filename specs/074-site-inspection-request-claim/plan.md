# Site inspection request claim conformance Implementation Plan

**Goal:** Make the existing successful Site inspection claim audit/outbox transition conform to the current Site event contract.

**Architecture:** Keep the existing controller, scoped authorization, transaction, row lock, and repository boundaries. The contract schema permits the already-defined claim transition in the existing `workflow.transition.committed` envelope; the service emits the schema's producer identity while preserving atomic persistence.

**Tech stack:** Laravel/PHP, MySQL integration test, JSON Schema, PHPUnit.

**Spec:** `specs/074-site-inspection-request-claim/spec.md`

## Constraints

- Do not alter external lifecycle, quantity, deadline, scheduling, notification, or legal-policy behavior.
- Do not use browser-provided authority or version facts.
- Use the existing `workflow.transition.committed` event type only.
- Keep claim, audit, and outbox in the existing database transaction.
- Preserve all unrelated dirty and untracked work.

## Review focus

- A claim event must retain `site.ir.claim`, rather than substituting a new event type.
- The producer must match the Site committed-event contract exactly.
- A concurrent second claimant must not produce a second event or audit row.
- A replay with the same idempotency key must return the historical claim without another event.
- Stale Design/evidence or revoked scope must remain denied before any claim-side write.

### Task 1: Pin claim event conformance

**Files:**

- Modify: `apps/api/tests/Feature/Contracts/ExecutionAppointmentLookupTest.php`
- Modify: `contracts/schemas/site-contracts.schema.json`
- Modify: `apps/api/app/Modules/Site/Services/ClaimSiteInspection.php`

**Consumes:** existing successful claim fixture and `SiteCommittedEvent` schema.

**Produces:** a successful claim event with contract-valid producer and transition values.

- [ ] Add focused assertions that the successful claim's persisted outbox event carries producer `site-contract` / `1.0.0` and transition `site.ir.claim`.
- [ ] Run the focused test and record the expected RED failure against the current `site` / `0.1.0` payload.
- [ ] Extend only the existing Site committed-event transition enum with its already-pinned claim command, and update the claim service producer fields to those exact schema values.
- [ ] Re-run the focused test and record GREEN.
- [ ] Run the specified API, contract, static, format, web, and diff checks; record exact results in `verification.md`.

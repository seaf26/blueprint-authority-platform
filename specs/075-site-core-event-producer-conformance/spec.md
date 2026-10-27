# Site core event producer conformance

## Brief

- **Task ID:** SITE-CORE-EVENT-PRODUCER-CONFORMANCE-01
- **Starting revision:** `eacc924a9a18b895b1e87480dfb3854ac8e0a690` on `feature/dashboard-login-action-gates`.
- **Status:** active local work; Seaf review remains pending at the end of the overall goal.
- **Owned files:** `apps/api/app/Modules/Site/Events/SiteCommittedEventEnvelope.php`, `apps/api/app/Modules/Site/Services/SubmitSiteInspection.php`, `apps/api/tests/Unit/Site/SiteCommittedEventEnvelopeTest.php`, `contracts/scripts/validate-site-runtime-envelope.test.mjs`, and this folder's task materials.
- **Dependencies:** existing `SiteCommittedEvent` in `contracts/schemas/site-contracts.schema.json`, existing Site transactional repositories and focused MySQL integration fixture.

## Scope

The accepted Site committed-event envelope pins producer identity as `site-contract` version `1.0.0`. This slice aligns only inspection submission, whose payload has no extra fields and validates against the composed envelope. Claim remains covered by the preceding slice.

Grade C and Grade D retain required `recordRef`/`correctionIrRef`/`linkedNcrRef` payload links. The inherited event envelope rejects those additional fields, and the approved schema supplies no mapping for them. Their pre-existing producer literals are therefore deliberately unchanged; changing their producer would claim conformance while leaving their full events invalid.

No event type, transition, payload field, source type, workflow state, authority rule, evidence pin, quantity, deadline, notification, or legal/business policy changes. Existing Site services whose transitions are outside `SiteCommittedEvent` are deliberately excluded; expanding that envelope requires an approved contract decision.

## Acceptance

1. Persisted successful submission outbox events retain their current transition/result/evidence semantics and use producer `{name: site-contract, version: 1.0.0}`.
2. Existing claim conformance remains unchanged.
3. Submission remains atomic with its existing state change, audit, and idempotency receipt.
4. Grade C/D remain blocked from producer alignment until an approved envelope mapping exists; their links and evidence are not dropped.

## Limits and next dependency

The shared MySQL test schema is incomplete and must not be reset or repaired by this task. No isolated MySQL service is available locally. A clean isolated MySQL run must still confirm persisted submission output. Grade C/D additionally need an approved exact event payload mapping before their producer can change. This task does not mark any Site story Done.

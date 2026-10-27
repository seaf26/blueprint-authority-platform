# Site core event producer conformance Implementation Plan

**Goal:** Align the schema-valid Site inspection submission outbox producer with `SiteCommittedEvent`.

**Architecture:** Leave controller, policy, service transaction, repository, and event payload shape intact. A pure envelope helper pins approved metadata without changing the submission payload; a composed-schema Node test proves that representative payload is valid. Grade C/D are excluded because their existing link fields lack an approved payload mapping.

**Tech stack:** Laravel/PHP, MySQL integration test, JSON Schema contract.

**Spec:** `specs/075-site-core-event-producer-conformance/spec.md`

## Constraints

- Use only the existing `workflow.transition.committed` envelope and `site.ir.submit` transition.
- Preserve exact evidence, current source checks, idempotency, audit/outbox atomicity, and all user work.
- Do not alter Site emitters with transitions not in the current `SiteCommittedEvent` contract.
- Do not reset or repair the shared MySQL test schema.

### Task 1: Assert and align the valid submission event producer

**Files:**

- Create: `apps/api/app/Modules/Site/Events/SiteCommittedEventEnvelope.php`
- Create: `apps/api/tests/Unit/Site/SiteCommittedEventEnvelopeTest.php`
- Create: `contracts/scripts/validate-site-runtime-envelope.test.mjs`
- Modify: `apps/api/app/Modules/Site/Services/SubmitSiteInspection.php`

**Consumes:** current successful submit payload and `SiteCommittedEvent` producer pins.

**Produces:** contract-conformant submission producer metadata with unchanged transition and evidence.

- [x] Add a failing pure unit test for the helper, then implement the helper.
- [x] Add a Node 22 composed-schema test for the representative submission event.
- [x] Route only submission through the helper.
- [ ] On a clean isolated MySQL database, confirm the persisted submission outbox event end-to-end.

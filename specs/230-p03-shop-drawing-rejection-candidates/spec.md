# P-03 Shop-drawing rejection candidates

## Purpose

Show the Owner the exact third-and-later negative Site drawing-review history as a Penalties source candidate. The Owner feed is read-only: a candidate is not a Penalties liability decision, charge, or deduction. Site emits an internal source event for third-and-later negative reviews; Penalties retains the exact source reference and facts as immutable intake evidence for audit and future policy review.

## Authoritative sources

- Site's current `ListSiteContractorDrawingEscalations` scoped projection and immutable review history.
- The active Contract, completed current handover, current Owner `contract.read` grant, and awarded Contractor scope.
- The exact currently issued Tender penalty-rules FileVersion, when Penalties provenance matches the Contract's Tender package and version.
- The P-03 boundary recorded in `specs/009-payments-closeout-contracts/verification.md`: no automatic deduction or invented fee formula; Owner decision and active Contract rule are not supplied by this projection.
- PEN-01 allows a Pending candidate only under an exact signed rule version. The issued Tender rules source alone does not prove Contract signature, so this read projection never creates the Pending event.

## Acceptance for this slice

- Only the current Owner Administrator can read candidates, matching the existing penalty-rules private preview stream; Contractor and other Owner roles receive the concealed not-found response.
- Each candidate is the exact third-or-later rejected review in its drawing series, with exact drawing/review versions, reason, timestamp, and complete ordered rejection history.
- Rule-source preview is exposed only when the user's current scope also permits the existing rules-file stream and the reference matches the exact current Tender package version.
- The response remains explicitly `source-only-no-penalty-event` and contains no financial fields. The only new Penalties persistence is an immutable source-intake row; it is not a charge event and does not create an extra audit, user notification, or payment change. Site's existing review audit and notices remain unchanged.
- The active Penalty candidates page presents each exact drawing revision, decision, reason, and source history in English and Arabic and explains the no-charge boundary.
- The Penalties consumer requires exact scope with a valid company ID and binds outbox occurrence, envelope occurrence, and immutable decision time. Before retention it asks Site's read-only source interface to verify the exact Contract, immutable review and drawing versions, reviewer identity, each review command receipt in the contiguous parent-linked revision history, review command causation, reason and time, and the negative-review count through that series revision. The internal Site-to-Penalties event shape is pinned by `contracts/schemas/site-drawing-penalty-candidate-event.schema.json` and the synthetic `site-drawing-penalty-candidate-event.fixture.json`; contract regression sources are included in both normal and phase-integration test manifests.

## Verification status

Implementation and regression sources are on `dev`. No verification has been run for this slice. Keep P-03 open until coordinated MySQL authorization/lifecycle tests, OpenAPI and route validation, web checks, bilingual browser review, and independent review pass.

## Source-intake implementation checkpoint — 2026-11-11

- A negative review at ordinal three or later now adds `site.drawing.negative-review-candidate.recorded` to Site's existing transaction. It carries exact Site review/drawing refs, series and Contract versions, rejection ordinal, decision, reason, and server timestamp.
- The Penalties outbox consumer validates the event envelope and source shape, deduplicates through the shared inbox, and records the exact facts in an append-only source table. Changed facts are rejected both when a new event ID claims an existing review and when an existing event ID is replayed with changed content. Regression sources cover transaction emission, idempotent intake, replay integrity, malformed/non-eligible events, and absence of charge/payment fields.
- This is auditable source evidence only. The Owner candidate projection remains source-only; the signed-rule and separately authorized liability lifecycle remain unset. No formula, amount, debt, charge, reservation, deduction, or settlement is introduced. Runtime verification is deferred to the coordinated bulk pass.
- Follow-up source binding verifies that the reported rejection ordinal equals Site's immutable negative-review history through the exact series revision and that the source event is tied to the stored review command, drawing submission version, Contract scope, reason, and decision time. Envelope-only claims are rejected; no fee interpretation or financial state is added.

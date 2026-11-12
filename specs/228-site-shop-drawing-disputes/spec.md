# M-03 Shop Drawing Disputes

## Intent

Let an authorized Contractor challenge an exact negative shop-drawing review with a reason and supporting evidence, while preserving the review and drawing history as issued. The dispute is a procedural record. It must not approve the drawing, change its review result, release field work, alter payment eligibility, or create a financial charge.

## Scope and current source

- **Parent task:** M-03 / BA-M07.
- **Source records:** `site_contractor_drawings`, `site_contractor_drawing_reviews`, exact private `controlled_file_versions`.
- **Existing authorization:** contract-scoped `site.drawing.submit` for an active awarded Contractor, role restricted to `contractor-site-engineer` or `contractor-site-manager`, with current record-state restriction matching the exact negative drawing state.
- **Exact challenge target:** one immutable review whose decision is `rejected` or `revise-and-resubmit`, under the current Contract business version and active Site handover.
- **Evidence basis:** choose one or more already uploaded private drawing FileVersions from the same immutable drawing series. Every reference must match its exact `shop-drawing` owner, source record, source business version, project, awarded company, and Contract. This first slice adds no separate evidence-upload lifecycle.

## Approaches considered

1. Reuse the Grade A–D inspection dispute tables. Rejected because their source, release gates, and downstream inspection effects are specific to inspection grades.
2. Add an immutable Site shop-drawing dispute and command receipt, pinned to the exact review and existing series FileVersions. **Selected:** it preserves source lineage and uses the current Site command, audit, outbox, and scoped-file patterns without mixing inspection or payment effects.
3. Store a clarification/message against the drawing. Rejected because free-form communication does not provide an idempotent dispute record or an immutable link to the exact rejected review.

## Workflow

1. Contractor selects an exact negative review and records a non-empty reason plus one or more distinct FileVersion IDs from that same drawing series.
2. API rechecks current account mapping, company, active Contract/Site, exact current review, exact series membership, current grant, and each FileVersion owner before recording.
3. A successful submission writes one immutable dispute row, command receipt, audit event, and outbox event in one transaction. Exact retries return the historical receipt; command-ID reuse with different input is denied.
4. A second dispute for the same review is denied; dispute status remains `submitted` in this slice.
5. The bilingual Contractor history displays the exact dispute reference and submitted timestamp after refresh, and offers a progressive disclosure form only for reviews without a dispute.

## Explicit boundaries

- This implementation does not adjudicate the dispute, alter the drawing decision, release dependent work, approve a penalty, or affect payment.
- No submission deadline or business-day calendar is set. The five-business-day escalation remains unavailable until a project business calendar is configured and its policy is approved.
- No dispute outcome is invented. RE adjudication is a separate implementation slice.
- The Pending Penalty event is not created by dispute submission. Any candidate event requires separate rule provenance and Owner approval; no amount or deduction is stored here.
- No email, signature, external service, deployment, or production effect is enabled.

## Acceptance criteria

- Missing, duplicate, out-of-series, wrong-owner, stale-version, or inaccessible evidence references are rejected without dispute, receipt, audit, or outbox writes.
- A valid submission records the exact rejected review, Contract version, Contractor actor/company, reason, evidence refs, and server timestamp.
- Replaying the identical command returns the same dispute receipt without duplicate writes; changed command content using the same command ID is denied.
- A second dispute for the exact review is denied and does not change the original history.
- A revoked grant, changed account mapping, non-awarded company, stale Contract/review version, cross-Contract review ID, or non-negative decision is concealed/denied.
- Preview delivery is limited to the exact negative review's source FileVersion under the same active Contract and current grant; wrong-review, wrong-version, and cross-company references return no bytes and create no completion audit.
- Dispute submission leaves drawing state/version, inspection state, accepted quantity, payment state, and penalty records unchanged.
- The Contractor screen clearly distinguishes submitted dispute status from an adjudicated outcome and supports English/Arabic.

## Implementation checkpoint — 2026-11-11

The API migration, immutable dispute and command tables, exact-review command, audit/outbox writes, OpenAPI/route inventory, authenticated BFF route, and bilingual Contractor form/history projection are now implemented. The UI uses the rejected drawing's exact source FileVersion as its evidence, lets the Contractor preview it in-page through a bounded same-origin route, and requires a reason. The preview rechecks the exact negative review and exact file ownership and records delivery audits. The current `site.drawing.submit` permission remains the authorization basis; the API separately requires the exact review state to be negative. No calendar deadline, adjudication, payment, or penalty effect was added. Regression sources were updated but deliberately not run as part of the code-first batch.

**2026-11-11 follow-up:** the existing Consultant drawing review queue now includes a read-only, current-scope projection of submitted challenges, including the Contractor's reason, timestamp, and validated exact FileVersion refs. Reviewers can preview only those files pinned to that dispute through an audited private stream. The projection rechecks the exact current negative review, drawing, Contract, awarded company, Design source, appointment, discipline and record-state permission. It creates no adjudication outcome. See [spec 253](../253-m03-site-drawing-dispute-review-queue/spec.md); bulk verification and Owner acceptance remain pending.

## Required regression sources and later verification

- API/MySQL: allowed/denied scope, source pinning, evidence exactness, stale/revoked authority, retry conflict, uniqueness, rollback, immutable row, unchanged drawing/payment/penalty state, and private exact-review stream completion.
- Contract: route inventory, OpenAPI, request/receipt schema, and exact evidence fixture.
- Web: strict response parsing, bilingual empty/loading/denied/submitted states, and no false adjudicated state.
- Bulk verification remains deferred until the coding batch is complete.

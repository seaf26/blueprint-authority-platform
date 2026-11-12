# Site dispute operative decision reference

## Goal

Show authorized Owner, Resident Engineer, and Contractor participants which immutable Grade C/D decision is currently operative after dispute review, without rewriting the original grade or creating an accepted quantity.

## Source of truth

- The immutable original `site_grade_disputes.original_decision_id` and `original_decision_business_version` identify the original Grade C/D decision.
- Append-only `site_grade_dispute_actions` holds RE review and Owner final decision outcomes.
- A final `overturned` decision makes its own immutable dispute-action reference the operative decision. An upheld final decision leaves the original grade decision operative.
- The history endpoint is Contract-scoped and requires current dispute read authority.

## Behavior

- History always returns both `originalDecisionRef` and `operativeDecisionRef`.
- With no overturn, `operativeDecisionRef` equals the original `inspection-grade` reference.
- With a final overturn, it equals that exact `site-grade-dispute-action` record and business version.
- The dashboard displays the current reference in English and Arabic alongside the immutable action timeline.
- No decision mutates the original inspection-grade record, releases a dependent inspection, or creates accepted quantity through this projection.

## Acceptance

1. A Grade C/D dispute with no completed overturn returns the original grade reference as operative.
2. A final overturn returns the exact immutable dispute-action reference as operative; API regression sources cover the original reference after an upheld RE review and the Owner-final overturn path.
3. The strict Web parser rejects absent, malformed, or unsupported operative-reference types and preserves the exact record type/version.
4. English and Arabic Site views label and display the exact current operative reference.
5. The projection remains behind current Contract-scoped dispute access and does not alter workflow or payment state.

## Verification state

API and Web regression sources, the Site OpenAPI phase schema, the strict dashboard parser, and EN/AR presentation were updated in the current feature worktree. No checks were run; include this slice in the coordinated Site/API/MySQL, contract, Web, independent-review, and bilingual browser pass. E-06/W-05 remain open.

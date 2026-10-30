# Tender Review and Award — Approved Design

**Status:** Approved by Seaf on 2026-10-29 in the task authorizing this documentation patch.
**Source:** `spec.md`; this portable in-repository copy replaces the unavailable external design reference.
**Decision record:** The owner-approved resolutions are to be recorded by Seaf on Notion page `Tender — module review` as a dated, versioned successor addendum to TEN-01 v1 before runtime work. TEN-01 v1 must remain unchanged. This file records the approval and design scope; it is not the Notion amendment.

## Approved scope

- Tender evaluation uses tender-configured technical criteria, scales, weights and evidence requirements. Financial criteria and scores are rejected; financial-envelope opening, BOQ rates, and price review remain closed for this slice.
- Every criterion score is attributable to its assessor and evidence and pins the exact bid and package versions assessed. Prior bid, package, criteria, addendum and decision versions remain immutable.
- Recommendation, award, LOA, alternatives as award options, and the Tender-to-Contracts handoff are deferred until secure financial opening and price review are separately designed and approved.
- Clarification dispatch requires explicit user confirmation of recipient and content. Acceptance coverage uses a fake email transport after confirmation, verifies the confirmed dispatch details, and never contacts a live provider.
- Bidder-specific clarification replies require unique request correlation and an authorized sender supplied only by a trusted internal adapter after future provider-signature verification. Ambiguous or mismatched replies are quarantined with audit/outbox evidence references; no public HTTP caller may claim a bidder sender. Common-scope changes use the formal addendum and resubmission path.
- Named bid team members and CV evidence are version-pinned. Site owns post-award team changes and blocks commencement without current Consultant approval for the exact person/version.
- Existing authorization, audit, outbox, sealed-opening, signature and module-ownership boundaries remain in force. Browser UI remains deferred pending auth/session decisions; runtime work remains blocked until the Notion successor addendum is recorded.

## Acceptance boundary

Use synthetic data for contract and API acceptance coverage. No live email/provider, award, signature, payment, deployment or staging effect is part of the approved design.

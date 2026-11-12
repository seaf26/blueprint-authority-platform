# Owner Tender clarification answer draft protection

## Purpose

Protect the Owner committee's official answer, disposition, and optional reason before recording the versioned response to a Contractor clarification.

## Acceptance

- Editing the disposition, answer, or reason marks the draft unsaved and enables the shared bilingual navigation warning.
- The request remains bound to the exact clarification record/concurrency/business version.
- Identical retries reuse their idempotency key; changed response facts use a new key.
- Network, server, or malformed successful outcomes lock the form and require refresh to resolve whether the answer was recorded.
- Only the existing accepted `200`/`202` response clears the draft before refresh.
- Scope-change-pending semantics and no email delivery remain unchanged.

## Verification plan

Deferred source assertions are in `apps/web/scripts/tender-clarification-route.test.mjs`. Include them in the final Web script suite and Owner EN/AR walkthrough for answers, out-of-scope decisions, pending scope-change responses, stale versions, uncertain outcomes, and confirmed issue. No checks were run during the coding batch.

## Status

Implementation is present but unverified. T-03/W-05 remain open pending bulk verification, independent review, and owner acceptance.

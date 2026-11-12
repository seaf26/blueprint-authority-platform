# Contractor Tender clarification draft protection

## Purpose

Protect the Contractor's question and exact issued-document FileVersion selection before submitting a private Tender clarification.

## Acceptance

- Editing question text or source document marks the draft unsaved with EN/AR status and shared navigation protection.
- The clarification payload remains pinned to the current package business/concurrency versions and selected FileVersion.
- Identical retries reuse the same idempotency key; changing payload facts creates a new key.
- Network, server, or malformed successful outcomes lock the form and require refresh to resolve whether the question was recorded.
- Only a confirmed `201` response with a clarification ID resets the form and clears its dirty marker.
- Existing private-to-company/appointed Project Director visibility, scope-change pending/addendum boundary, and no-email behavior remain unchanged.

## Verification plan

Deferred source assertions are in `apps/web/scripts/tender-addendum-ui.test.mjs`. Include them in the final Web suite and authenticated Contractor EN/AR walkthrough for unchanged retry, changed question/source, success, stale package, and uncertain outcomes. No checks were run during the coding batch.

## Status

Implementation is present but unverified. T-03/W-05 remain open pending bulk verification, independent review, and owner acceptance.

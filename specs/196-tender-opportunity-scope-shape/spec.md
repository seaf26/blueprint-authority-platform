# Tender opportunity scope projection

## Goal

Keep the Contractor browse page aligned with the published Tender scope contract and render section references as readable values.

## Behavior

- Accept only the scope kinds `full_project` and `sections`.
- A full-project scope has no section references; a section scope has exactly one nonblank string reference, matching the package-publication request contract.
- Reject malformed arrays, objects, unknown scope kinds, or kind/cardinality mismatches as an unavailable opportunity response instead of stringifying arbitrary data into the UI.
- Display the exact configured section reference in its natural text direction.

## Invariants

- The API remains the authority for published opportunities, current registration permissions, and the Tender record versions.
- Scope validation does not expand access or expose other bidders, bids, or financial data.
- No package, registration, or other workflow behavior changes.

## Verification

Regression source: `apps/web/scripts/dashboard-data.test.mjs`. Defer execution to the final web/API/contracts bulk pass and bilingual Contractor browser walkthrough.

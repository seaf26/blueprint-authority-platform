# Tender registration exact replay

## Goal

Ensure retrying a Contractor's register-interest command can return its original result only while the immutable registration and event still match the command's exact scope and actor.

## Required behavior

- Re-resolve the current account mapping and current `tender.register` authority before any replay path, including command-collision recovery.
- Lock the current Tender row and the stored command, then bind the command to its recorded Tender and Project.
- Resolve the Contractor's registration by exact Tender/company and require its ID, representative account, registered state, version, original command ID, and fingerprint to match the stored command/result.
- Resolve the exact `tender.registration` outbox event by event ID and aggregate ID. Require the expected event source, scope, actor attribution, command causation, transition, result ref, and empty evidence list.
- Return the original committed result only after every persisted relation matches. Any missing, malformed, cross-scope, or changed relation returns an idempotency conflict and creates no new registration, audit, or event.
- Preserve normal registration behavior, current version/eligibility checks, and one registration per Contractor company per published Tender.

## Boundaries

- This does not change registration eligibility, role assignment, deadlines, addenda, prequalification, bid contents, or financial envelope behavior.
- It does not create notifications or external effects.

## Regression sources and status

`TenderRegistrationTest` covers normal exact replay and new negative cases for a registration row whose command binding changed and an outbox event whose company scope changed. The source has not been run; include the API/MySQL Tender lifecycle suite in bulk verification. T-01/T-07 and PL-03 remain open pending full acceptance, verification, and review.

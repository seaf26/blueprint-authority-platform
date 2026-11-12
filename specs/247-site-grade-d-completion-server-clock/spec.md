# Grade D correction completion time uses the API clock

## Purpose

Contractor-submitted Grade D correction responses record when the correction work was completed. Browser wall-clock drift must not make the form incorrectly reject a valid timestamp or accept a future timestamp without server review.

## Contract

- The scoped inspection read already returns API `meta.data_as_of`; the server-side adapter carries a valid timestamp to the page when available.
- The response form compares the entered completion time to the API timestamp advanced by monotonic browser elapsed time.
- When no valid server timestamp is available, the UI does not make a wall-clock-based future-time decision. The API's transactional check remains authoritative.
- The response command, immutable completion timestamp, evidence requirements, and API validation are unchanged.

## Acceptance evidence

- Adapter regression source verifies the API timestamp is projected.
- UI regression source verifies the API anchor and monotonic elapsed time are used and that `Date.now()` is not used for this validation.
- API, web, and authenticated browser checks are deferred to the coordinated bulk pass. This specification does not claim those checks have passed.

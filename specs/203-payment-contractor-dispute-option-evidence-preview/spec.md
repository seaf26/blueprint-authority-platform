# Contractor IPC dispute option evidence preview

## Purpose

Allow a Contractor to inspect the exact source files for a current quantity-dispute option in the existing in-page preview, without exposing arbitrary project files or relying on file-version identifiers alone.

## Acceptance criteria

- The Contractor options page previews only the exact Contractor or QS evidence FileVersions included in the current authorized option projection.
- The API rechecks the current Contractor queue and authority, active Contract and completed handover, exact claim line and IPC business version, immutable Project/Contract owner scope, owner tuple, and checksum pin before streaming bytes.
- Guessed, stale, replaced, cross-company, cross-project, cross-contract, unrelated, and unsupported-source references return a non-enumerating not-found result.
- Delivery is private, `no-store`, `nosniff`, byte-length checked, checksum verified, and audited at stream start and successful completion.
- The dashboard preview and fallback labels use the existing English/Arabic Site evidence preview, with RTL page direction and readable technical identifiers.
- Regression sources cover a guessed/unpinned FileVersion denial and the BFF/page/API stream boundaries.

## Scope boundaries

- No new evidence upload, dispute decision, payment action, or permission is introduced.
- No tests, builds, lint, typechecks, contract validators, database commands, or browser walkthroughs were run as part of the coding checkpoint. These remain in the coordinated bulk verification.

## Implementation record

- Added a Payments-owned stream, controller, exact route, OpenAPI entry, aggregate OpenAPI reference, and route-inventory fixture entry.
- Added same-origin BFF route and strict binary-response validation.
- Replaced raw FileVersion IDs on the Contractor dispute options page with localized in-page previews.
- Added deferred API and web regression sources. Runtime evidence remains pending bulk verification.

# PL-04 exact-file delivery decision

**Decision date:** 2026-11-05  
**Decision source:** Owner selection in the project implementation discussion  
**Status:** Approved direction; PL-04 remains In progress.

## Selected contract

- Deliver one exact FileVersion per authenticated API request as a policy-scoped byte stream.
- Resolve the actor, project/company authority, owning record, business version, and FileVersion association on the server. Callers cannot select an arbitrary owning record type.
- Return a private, non-cacheable response with content sniffing disabled. Do not return storage keys, object version identifiers, checksums, or provider URLs.
- Record a delivery start. Record completion only when streaming reports the full expected byte count and the connection was not aborted.
- Do not add bulk export or signed URLs in this slice.

## First runtime slice

Project BOQ, conditions, and specifications use the Project Document Register. Delivery requires current Owner procurement authority scoped to the project and an exact match across project, document, immutable business version, and FileVersion owner metadata. Unauthorized, guessed, or mismatched identifiers return the same not-found response. The implementation and its synthetic acceptance tests are local development work only.

## Remaining PL-04 acceptance

This slice does not close PL-04. The remaining work includes verifying access across all module-owned file routes and notifications, broader two-company guessed-ID denial, approved export behavior for each record type, hosted verification, and the full acceptance evidence in the Notion task. Tender prices remain sealed; no financial file is exposed by this route.

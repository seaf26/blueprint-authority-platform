# PL-05 — Immutable file-revision and exact-version access slice

**Status:** implementation evidence updated for the approved request-bound delivery contract; PL-05 remains open pending the agreed bulk verification pass and Seaf review.

## Brief

- **Current workcopy:** `feature/blueprint-completion`, preserving all pre-existing uncommitted work and `tmp/`.
- **Owned files:** this PL-05 brief and verification checkpoint. Existing ControlledEvidence and owner-module delivery code was inspected only; no duplicate delivery route or cross-module write is in scope.
- **Authority:** PL-05 done criteria; `controlled-evidence/v1` and `workflow-common/v1`; Design and Tender exact-version contracts; the owner-approved [PL-04 authenticated exact-file stream decision](../019-controlled-evidence-contracts/pl04-delivery-decision.md); and the PL-04 route inventory.
- **Delivery decision:** access is one authenticated, policy-scoped private byte stream for one exact FileVersion per request. The server reauthorizes the current actor, current session/grant, project/company scope, owning record, immutable business version, and FileVersion membership before opening private bytes. This design has no independent access capability, bearer URL, or capability lifetime.
- **Existing implementation:** replacement appends a distinct linked FileVersion/object version with checksum and correction provenance while preserving the original row and prior issue pins. Existing owner-module exact-file routes perform the owning-record authorization and membership check; ControlledEvidence keeps storage identifiers internal and supplies the private stream/completion primitives. The route inventory found existing Project, Design, Tender, Site, and Contract owner paths, so a generic ControlledEvidence delivery API would duplicate authority and violate the no-caller-selected-owner-type boundary.
- **Checks:** focused ControlledEvidence and owning-route regressions, API suite, Pint, PHPStan, repository contract validators, API route/contract checks where relevant, whitespace check, and MySQL only if a disposable service is available.
- **Next dependency:** the agreed final bulk verification and a Seaf-reviewed production session/authentication design. No provider configuration, signed URL, default TTL, or external storage decision is needed for this request-bound stream slice.

## Explicit boundaries

No public or guessable URL, signed URL, access-capability TTL, external bucket/provider contact, retention duration, retention/deletion behavior, browser delivery, cross-module write, issue mutation, commit, push, merge, or deployment is part of this work.

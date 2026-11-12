# Task 101 — Define the shared audit-event contract

- **Status:** contract slice in progress; runtime implementation and owner review remain open.
- **Task:** extend PL-01 shared contracts for the PL-06 audit foundation without deciding Egyptian signature validity, audit-export permissions, or retention.
- **Current revision:** `afcd8606be0f522a653d397c4d515a0082b3bca4` on `feature/shared-audit-event-contracts`.
- **Owned files:** `contracts/schemas/audit-event.schema.json`, `contracts/fixtures/audit-event.fixture.json`, validator and focused tests, package/test registry, this brief.
- **Authority:** PL-06 done criteria require actor, role, organisation, IP, server time, record ID, before/after versions and decision; access-grant contracts define the committed `identity.access-grant.issued`, `identity.access-grant.narrowed`, and `identity.access-grant.revoked` changes.
- **Checks:** focused fixture/schema tests, aggregate contract validation, formatter, and `git diff --check`.
- **Next dependency:** PL-06 MySQL append-only audit writer; scoped Auditor export requires a separately approved permission contract.

This contract records committed access-grant issuance, narrowing, and revocation examples only. It does not choose public API routes, export behavior, retention duration, or legal-signature methods, and it does not claim that the full PL-06 task is complete.

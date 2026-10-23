# Plan — PL-01 phase event integration

1. Confirm the shared base and each supplied candidate are clean and exactly at
   their verified SHA; cherry-pick them with provenance in phase order.
2. Reconcile only cross-cutting contract registry/OpenAPI/documentation conflicts.
   Do not alter a phase decision; surface an owner correction if one is needed.
3. Add a single schema-backed integration fixture and validator with tests first,
   covering cross-phase source, company, authority, evidence, and transport
   boundary relationships.
4. Register all suites and flat schemas in the master entrypoints, then run the
   complete contract tests, fixture validation, OpenAPI lint/bundle/examples,
   corruption/payload checks, and diff hygiene.
5. Commit locally and hand the exact SHA plus a verification record to a fresh
   independent verifier. No main merge, push, deploy, provider, or payment action.

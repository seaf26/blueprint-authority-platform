# Plan

1. Add closed shared definitions for exact record, concurrency, business, settings, grant, and projection versions; immutable evidence; commands/results; and consumer progress.
2. Add a v2 canonical event envelope with closed, phase-bound payload alternatives while retaining event v1 byte-for-byte.
3. Add a synthetic workflow fixture and a standalone validator that derives outcomes from facts, then register it in the master validator and master test entry point.
4. Document criterion-level candidate evidence, validation interface, unresolved decisions, and verification commands.

No app, OpenAPI, CI, package, storage, policy, worker, or runtime changes are in scope.

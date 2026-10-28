# Controlled Evidence contracts implementation plan

**Goal:** Add synthetic, version-pinned Controlled Evidence proof without changing business modules or public APIs.

**Architecture:** A closed contract schema composes the existing shared `EvidenceRef`/`ScopeRef` shapes. A separate fixture schema holds trusted synthetic facts and public selectors. The validator re-derives every decision from those facts, preserving exact version lineage and emitting only safe response DTOs. Aggregate registration remains a narrow import/call change; the frozen PL-01 inventory receives only a reviewed registration-line allowance.

**Tech stack:** JSON Schema draft 2020-12, Ajv 8, Node 22 built-in test runner.

## Tasks

1. Write the spec019 documents and closed schemas for FileVersion metadata, issue manifests, conversion associations, private selectors/results, and synthetic fixtures.
2. Write failing focused tests for accepted fixture validation and representative negative mutations: issue pin mismatch, changed FileVersion identity, stale/revoked/partial authority, wrong-source conversion, and unsafe response disclosure.
3. Implement the evaluator and invariant validator, then add the connected fixture and make the focused tests pass.
4. Register the standalone suite in the aggregate validator/test and document its contract boundary in the contracts README.
5. Permit exactly the two spec019 aggregate registration lines in the frozen PL-01 evidence hash path, with regressions for arbitrary edits, altered assertions, and stale pins.
6. Run focused, aggregate, OpenAPI, coverage, whitespace, and Node 22 checks; record measured results and proof limits in `verification.md`.

## Review focus

- An issued manifest must retain the original complete EvidenceRef even after a later replacement.
- A FileVersion ID cannot be reused with altered bytes, object version, owner revision, or scope.
- A valid session alone, platform privilege, record visibility, or combined partial grants must not authorize contents.
- Derivative/PDF readiness must match the requested exact source pin and must not alter business approval/field-use state.
- Denied and enumeration-safe responses must not contain private metadata, storage/provider identifiers, or authorization evidence.

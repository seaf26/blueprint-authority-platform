# PL-01 Accepted Evidence Reconciliation

**Feature Branch**: `feature/pl-01-evidence-reconciliation`
**Created**: 2026-10-27
**Status**: Ready for implementation

## Purpose

Explain why the current PL-01 coverage validator reports drift in accepted Tender, Contracts, and Site evidence, while preserving every accepted pin. This is an audit aid only; it cannot approve, replace, or rewrite evidence.

## User Story 1 - Inspect accepted-evidence drift (Priority: P1)

As a reviewer, I need a deterministic report of each mismatch between accepted evidence and the current contract files, so I can understand what changed before deciding how to handle it.

**Independent Test**: Run the report twice on unchanged inputs and compare byte-for-byte output; validate each mismatch against the accepted coverage manifest and source files.

### Acceptance Scenarios

1. **Given** the current accepted coverage manifest, **when** the report runs, **then** it lists every scoped schema, fixture, test assertion, and OpenAPI operation whose current evidence differs from its accepted pin.
2. **Given** a named accepted test assertion or API operation, **when** it has drifted or disappeared, **then** the report identifies its criterion, exact test title or route/method/operationId, accepted fingerprint, current fingerprint or missing status, and source paths.
3. **Given** the same repository state, **when** the report runs repeatedly, **then** it produces identical output and exit behavior.

## Requirements

- **FR-001**: Read `contracts/coverage/pl-01-source-index.json`, `pl-01-coverage.json`, the coverage schema, and referenced phase evidence without modifying them.
- **FR-002**: Inspect accepted evidence entries `EV-TENDER`, `EV-CONTRACTS`, and `EV-SITE` only; report schema, fixture, whole-test-file, criterion assertion, and API operation drift.
- **FR-003**: Each report entry MUST identify evidence ID, criterion ID where applicable, accepted/current SHA-256 values, exact path, locator, and whether the evidence is changed, missing, malformed, or unchanged.
- **FR-004**: API operation entries MUST be verified against the current OpenAPI source and report the manifest-pinned route, HTTP method, and operationId exactly.
- **FR-005**: Include a concise review decision for each entry: retain prior proof, propose current evidence for later owner review, or record as a new gap. The tool MUST NOT choose for the owner.
- **FR-006**: Reject unsafe paths and malformed manifest/source records with a non-zero result and actionable diagnostics.
- **FR-007**: Tests MUST prove deterministic output, correct locator extraction, stale/missing operation detection, and absence of writes to accepted pins.
- **FR-008**: The existing PL-01 coverage validator MUST remain authoritative and continue to emit all 22 current diagnostics. By owner-authorized CI policy, only this exact once-each set is non-blocking while it is printed as `owner-review-required`, not accepted or resolved: the EV-IDENTITY test-file drift; EV-TENDER test/schema/fixture plus BA-T09#1/#3/#4 assertion/operation drift; EV-CONTRACTS BA-M12#1/#2/#4 operation drift; EV-SITE test/schema/fixture plus BA-E06#1/#3 and BA-E07#1 operation drift; and EV-PAYMENTS test-file plus BA-F09#1/#2/#3 operation drift. A missing, duplicate, changed, or additional diagnostic MUST fail CI. This policy does not accept, replace, or rewrite evidence.

## Scope Boundaries

- Do not edit `contracts/coverage/pl-01-source-index.json`, `contracts/coverage/pl-01-coverage.json`, the coverage schema, accepted artifact files, or accepted validator pins.
- Do not update accepted fingerprints or remap criteria. The CI runner may classify only the FR-008 exact owner-review-required set while continuing to print it.
- Do not declare any story, criterion, or gate accepted or complete.
- No dashboard UI, workflow changes, or database changes.

## Success Criteria

- **SC-001**: Every drifted item in the three scoped evidence records has an exact, reproducible report entry.
- **SC-002**: Two runs on identical inputs produce identical report bytes.
- **SC-003**: Accepted coverage pins and source-index files remain byte-identical after the report and its tests run.
- **SC-004**: A reviewer can decide among retain, review-current, or new-gap for each finding without inferring which choice the tool made.

## Assumptions

- Existing coverage manifest references are the accepted baseline for locating evidence.
- SHA-256 is the fingerprint format already used by PL-01 validation.
- The report is advisory and does not replace owner review or the existing validator.

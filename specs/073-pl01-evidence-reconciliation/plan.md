# Implementation Plan: PL-01 Accepted Evidence Reconciliation

**Branch**: `feature/pl-01-evidence-reconciliation` | **Date**: 2026-10-27 | **Spec**: [spec.md](spec.md)

## Summary

Add a read-only deterministic reconciliation command and focused tests for the accepted Tender, Contracts, and Site evidence records. Derive the findings from accepted manifest locators and current source files. Keep accepted pins untouched and preserve the existing coverage validator as the source of truth.

## Technical Context

**Language/Version**: JavaScript ESM, repository requires Node.js >=22
**Primary Dependencies**: Existing Node.js and contract tooling; no new dependency expected
**Storage**: Repository files only; no database access
**Testing**: Node test runner in `contracts/scripts`
**Target Platform**: Local development and CI
**Project Type**: Monorepo contract audit utility
**Constraints**: Read-only inputs, deterministic output, reject unsafe paths, no acceptance claims
**Scale/Scope**: Three accepted evidence records and their referenced artifacts

## Design

1. Add a reconciliation script under `contracts/scripts/` that reads the accepted manifest and source index, safely resolves referenced paths, computes current fingerprints, and extracts exact assertion and OpenAPI operation status.
2. Emit stable JSON to stdout (or a specified output path outside protected accepted inputs); sort all report entries by evidence ID, artifact path, criterion, and locator.
3. Add a schema for the report if useful, plus focused `node:test` coverage using copied temporary fixtures. Tests must include changed and removed test/API locators and reject path traversal.
4. Keep the scope limited to EV-TENDER, EV-CONTRACTS, and EV-SITE. Report each finding with neutral owner-review choices; do not auto-update evidence.
5. Apply the owner-authorized FR-008 CI boundary: preserve and print the exact 22 current diagnostics as owner-review-required, permit only that once-each set through the aggregate gate, and fail closed for missing, duplicate, changed, or additional diagnostics.

## Project Structure

```text
contracts/scripts/reconcile-pl-01-evidence.mjs
contracts/scripts/reconcile-pl-01-evidence.test.mjs
specs/073-pl01-evidence-reconciliation/
├── spec.md
├── plan.md
├── tasks.md
└── verification.md
```

**Structure Decision**: Extend the existing contract tooling in `contracts/scripts/`; do not add runtime application code.

## Acceptance Gate

- Focused reconciliation tests pass under Node.js >=22.
- Output is deterministic; malformed and unsafe inputs fail closed.
- The raw PL-01 validator result remains visible; the aggregate CI classifier permits only the exact FR-008 owner-review-required set and otherwise fails closed.
- Accepted index, manifest, schema, and evidence pins are byte-identical before and after.
- No acceptance/completion claim is emitted.

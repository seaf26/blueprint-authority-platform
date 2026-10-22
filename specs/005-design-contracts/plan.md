# Plan

1. Reuse workflow common v1 `$defs` and closed event envelope v2 without changing shared files.
2. Define closed Design aggregate/read/command/result/transition and derived v2 event specializations.
3. Supply deterministic synthetic supplied facts and derive outcomes from those facts, not expected values.
4. Publish a standalone scoped-read/explicit-command OpenAPI candidate and verify schemas, guards, events, OpenAPI, inherited suite, and whitespace.

Integration owner: register this slice in any aggregate discovery/master suite only after independent verification. Import `validateDesign` from `contracts/scripts/validate-design.mjs`; run `node contracts/scripts/validate-design.mjs` (nonzero on failure). The fixture override is shallow top-level merge.

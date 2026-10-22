# Plan: Identity and project contract slice

1. Preserve the accepted PL-00 v1 grant artifact under a legacy foundation-only filename and retain the existing foundation manifest/fixture references unchanged.
2. Define strict canonical v2 Identity, Project, Scope/Grant and fixture schemas with distinct version fields and foreign-reference boundaries.
3. Add fixed synthetic access data and source-linked scenarios that state expected disclosure/effects without acting as a production authorization engine.
4. Extend the existing Node/Ajv validator to compile both suites and verify fixture graph/safety invariants, with real negative fixture mutations.
5. Run the scoped Node checks and `git diff --check`; submit a local feature commit for a fresh independent verifier.

## Dependency

The next slice may bind this vocabulary to current-actor and permitted-project list/detail OpenAPI only after choosing and documenting its OpenAPI validation strategy. Full PL-01 still needs all-five-phase coverage.

# Implementation plan — Design comment lifecycle notices

1. Reuse the project notification resolver contract with Design-owned exact comment resolvers.
2. Carry transition event IDs into notices for comment raise, Consultant resolution, and Owner dispute.
3. Restrict each notice to the exact currently assigned recipient while comment state and current Design authority allow that party to act.
4. Add fixed codes, exact same-project comment targets, bilingual panel copy, OpenAPI, and strict Web projection allowlists.
5. Add deferred API and Web regression sources for lifecycle event binding, stale-state suppression, and safe target parsing.
6. Defer tests, lint, typecheck, OpenAPI validation, build, and browser walkthrough to the coordinated bulk pass.

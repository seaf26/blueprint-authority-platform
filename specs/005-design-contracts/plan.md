# Plan

1. Reuse workflow common v1 and the two closed event envelope v2 alternatives without changing shared files.
2. Define phase-owned authoritative synthetic facts, normalized commands, public DTOs, internal events and explicit exact-reference guards.
3. Exercise positive and corrupt/denied issue, receipt, comment, signoff, CEO, freeze and all-five handoff cases; classify unmodeled commands as unevaluated.
4. Lint/bundle standalone Design OpenAPI, run Design and inherited contract checks on Node 22, then give the exact verified commit to local cumulative integration.

Integration owner registers the new suite in central discovery after fresh verification. Import `validateDesign` from `contracts/scripts/validate-design.mjs`; standalone command is `node contracts/scripts/validate-design.mjs`. The fixture override is a shallow top-level merge. This phase does not edit shared registration.

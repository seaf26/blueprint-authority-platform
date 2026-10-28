# PL-01 shared contract coverage inventory

## Brief

- **Task:** PL-01 coverage inventory (a requirements-to-evidence map and shared entity/ownership diagram).
- **Owned files:** `contracts/coverage/*`, the PL-01 coverage schema and validator, `docs/contracts/shared-entity-map.mmd`, this spec folder, and narrow aggregate-validator/README registration only.
- **Required contracts:** a committed, source-pinned inventory for 105 stories, 436 numbered criteria, 26 decisions, 75 task rows, and 10 release gates; a manifest that never infers runtime or owner acceptance.
- **Starting revision:** `ae7ca8b0d50caa19304743dfd807226c6bd4c5e7`.
- **Next dependency:** existing implementation tasks and gates own runtime completion; this slice supplies no runtime behavior, provider, auth, or policy selection.

## Scope

The map records the handoff source snapshot, traceability and honest contract evidence. It distinguishes accepted-contract evidence from proposed mappings and later runtime work. It does not change an accepted contract, expose private source content, choose a provider, or certify runtime acceptance.

# Scoped grant restrictions in runtime

## Goal

Persist the approved grant context/restriction fields when Identity issues a grant and enforce them as part of the same current grant tuple for every scoped action. Preserve local work; this is a review copy only.

## Source authority

- `contracts/schemas/scope-grant.schema.json` (v2)
- `contracts/schemas/scope-grant-v3.schema.json` (Design v3)
- `contracts/scripts/validate-contracts.mjs` and the accepted grant discipline tests
- `specs/003-identity-project-api-contracts/spec.md`
- `specs/012-grant-discipline-vocabulary/spec.md`
- `specs/029-permitted-project-list-runtime/verification.md`

## Acceptance checks

- Grant issue commands carry explicit `context` and `restrictions`; there are no permissive defaults.
- Persist those exact fields alongside the grant within the existing transaction. Existing rows without them remain fail-closed.
- Validate the complete approved v2/v3 shapes, enum vocabularies, wildcard exclusivity, and nonempty unique lists before writing.
- Authorization checks match one current grant's company, permission, scope, context, and restrictions. Grants cannot be combined to satisfy different dimensions.
- If a request omits phase, discipline, Design discipline, or server record state, it requires the matching approved `ALL_*` restriction. Caller input cannot supply record state.
- Design actions provide server-known phase and relevant Design disciplines to the policy; appointment checks still apply to the same role and project.
- Add tests for exact persistence, current-time/revocation behavior, missing and mismatched contexts, all-wildcard behavior, Design v3 selection, state restrictions, mixed-grant denial, and existing Design command paths.

## Safety boundaries

- No grant receives all-phase/all-discipline/all-state authority by default.
- No caller-provided record state is accepted.
- No lifecycle codes are invented. Project/design record status is supplied by the owning module or the action is denied.
- No new public grant endpoint is added; grant issuance remains behind its current mutation authorizer.
- No deployment, provider setup, or external payment work.

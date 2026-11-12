# Implementation plan

1. Use the Contract detail OpenAPI enums as the runtime validator source: the project-contract list operation exposes string `state` and `programme_status` fields with an already-enum `site_activation`, while the handover response exposes string `contract_state` and `programme_status`; neither OpenAPI surface changes in this slice. Malformed successful payloads use `{ status: "unavailable" }`, while `bff.ts` delegates list parsing to the runtime adapter.
2. Add exact-value validation for `state`, `programmeStatus`, and `siteActivation` at the runtime web API/data boundary without coercion, preserving the existing malformed-payload convention. Apply the same detail-enum validation locally in `siteTeamContractSummary` before it omits statuses from its output.
3. Narrow every Contract-facing exported declaration type to the existing exact OpenAPI literal unions and preserve the existing Contract ID mapping and optional/null semantics.
4. Add script-level regression cases for every declared enum value, unsupported values in each status field returning `{ status: "unavailable" }`, and unchanged IDs. Defer the executable `siteTeamContractSummary` malformed-upstream regression: the current Site Team script only checks page source and does not reach the helper, so no new infrastructure is added in this slice.
5. Record the focused web checks for bulk verification; do not run them during this coding batch.

## Constraints

- No API/OpenAPI/fixture/evidence-pin edits.
- No new status values, aliases, lifecycle transitions, or cross-phase reference normalization.
- Preserve unrelated worktree changes.

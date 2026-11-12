# Tasks

- [x] Confirm the runtime parser/mapper's `{ status: "unavailable" }` malformed-payload convention and exact API field mapping; `bff.ts` delegates list parsing to that adapter, while the list-schema and handover response string fields remain unchanged.
- [x] Validate Contract list status values against the Contract detail OpenAPI enums at the runtime web boundary, including the local `siteTeamContractSummary` detail-enum validation before it omits statuses from output.
- [x] Narrow every Contract-facing web declaration type to the existing enum values without changing optional/null semantics.
- [x] Add synthetic regression cases for every valid value, unknown values returning `{ status: "unavailable" }`, and ID preservation. Defer the executable `siteTeamContractSummary` regression until a BFF route/helper harness can assert valid-ID preservation and each malformed status's `{ status: "unavailable" }` result.
- [x] Keep accepted PL-01 pins, API contracts, and fixtures unchanged in this implementation slice.
- [ ] Run focused and bulk web verification only after the coding phase.

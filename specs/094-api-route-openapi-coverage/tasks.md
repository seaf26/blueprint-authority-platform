# Tasks — API route/OpenAPI coverage

- [x] Record the scoped brief, ownership boundary, required contracts, starting revision, and local-only status.
- [x] Capture the public Laravel `api/v1` method/URI/name inventory and add a focused Laravel drift regression.
- [x] Register a Node-only aggregate/phase route-coverage validator with a versioned unresolved-gap registry.
- [x] Correct existing Site aggregate OpenAPI registrations to use the external `/api/v1/...` path prefix without changing phase-operation semantics.
- [x] Run focused API, route-coverage, aggregate-integration, OpenAPI-lint, and diff checks.
- [x] Complete fresh independent review; replace the vacuous fixture-drift check and fail closed for malformed or duplicate exception entries.
- [ ] Obtain Seaf's exact-result acceptance; no owner acceptance or story completion is implied by these local checks.

## Independent verification checkpoint — 2026-10-28

- **Scope:** local, uncommitted work on `feature/site-rfi-answer-inspection-link`; no remote, deployment, database mutation, accepted-evidence pin, or owner-state action.
- **Confirmed corrections:** removed the vacuous Laravel self-comparison; the remaining focused test directly compares the live route collection with the committed inventory, which is the meaningful drift guard. The exception registry now rejects missing reasons and duplicate issue keys instead of silently accepting them.
- **Node runtime:** the local brief now names the bundled Node `v24.19.0` runtime, which satisfies the repository's Node `>=22` requirement. CI remains Node 22.
- **Open dependency:** the PL-01 accepted-evidence registry remains separately owner-gated. Its known stale-pin reports are not route-coverage evidence and were not changed.

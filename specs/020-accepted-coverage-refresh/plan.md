# Plan — PL-01 accepted coverage refresh

## Owner-approved full current-tree evidence refresh — 2026-11-01

Seaf approved rebaselining the remaining legacy PL-01 evidence after the Site notification routes and Tender review/OpenAPI additions were pushed. Refresh the eleven legacy evidence records against `d450b14b4294a822b3c4404dd0a2be9ccf6a0218`, including exact test titles/assertions and OpenAPI operation IDs. Preserve the separate `EV-CONTROLLED` revision, source index, criterion mappings, coverage/gap/decision semantics, and fail-closed detection of future drift. Do not treat the refresh as product completion or owner acceptance.

1. Add a failing coverage regression for the exact Controlled Evidence catalog, proposed mappings and bounded next-task exceptions.
2. Extend the coverage schema/validator with per-evidence accepted revision checks while preserving the eleven-record catalog digest and exact aggregate-registration reconstruction.
3. Add the accepted Controlled Evidence record and narrow residual coverage/gap/diagram updates.
4. Run focused, standalone/no-Git, aggregate, compatibility/lint and whitespace checks with Node 22.23.2.
5. Freeze the implementation commit for a fresh independent verifier. This plan does not authorise publication or acceptance.
6. Correct independently confirmed findings within the same ten files and record fresh local evidence before root-owned publication and acceptance gates.

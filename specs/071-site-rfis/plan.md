# Implementation plan

1. Add focused failing MySQL feature tests for contractor submission, strict source and immutable evidence pins, no-default-grant denial, Document Controller assignment to an execution-appointed target, and formal design answer authorization.
2. Add Site-owned RFI, routing, answer, command-receipt, and immutable-history tables. Keep the original question unchanged and record all actor/time facts server-side.
3. Implement thin Site controllers and transactional services using only the published Contracts, Identity, Design, and Controlled Evidence readers.
4. Require scoped grants and active appointments at every transition. Do not issue grants or mutate appointments.
5. Add typed BFF/dashboard paths only after the API contract is verified; preserve strict session/CSRF handling and opaque evidence IDs.
6. Verify focused API, schema/OpenAPI, PHP, BFF/UI, and web checks; record residual limitations separately.

## Guardrails

- An RFI response has no acceptance or payment semantics.
- For changed completed work, the Contractor submits a new IR and may link the exact issued answer. The answer itself cannot create or accept an IR. The ordinary IR authorization and source checks remain authoritative.
- Current source changes, mismatched idempotency keys, cross-company actors, and stale versions deny without partial writes.
- No module other than Site writes Site RFI tables; Site reads other modules only through their published interfaces.

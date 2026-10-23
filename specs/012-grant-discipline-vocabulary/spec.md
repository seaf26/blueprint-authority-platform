# PL-01 Design grant discipline vocabulary

## Brief

PL-01's accepted `scope-grant/v2` restriction vocabulary cannot express the
approved Design disciplines MEP, Low Current, or Civil. This bounded contract
slice adds `scope-grant/v3` for Design-context grants and consumes it in
synthetic direct Design reads and permitted-project list/detail checks.

## Scope

- Design is exactly `architectural`, `structural`, `mep`, `low-current`, and
  `civil`.
- Plumbing is recorded only as an MEP child/package datum. It is neither a
  Design discipline nor a child-grant rule.
- V3 keeps the v2 identity, company, scope, permission, role, time, version,
  status, grantor, and record-state dimensions, while fixing its context to
  Design and using the approved Design vocabulary.
- V2 remains byte-stable and legacy reads retain their existing behavior.
- Only a v2 Design grant limited to Architectural or Structural converts to v3;
  the conversion retains every non-restriction field. Wildcards, mixed arrays,
  Mechanical, Electrical, and Plumbing reject as a whole.

## Supported criteria

| Criterion | Evidence | Status |
| --- | --- | --- |
| BA-D01 AC1 | Exact five-discipline v3 taxonomy and source-derived reads | Partial |
| BA-D01 AC2 | MEP child metadata includes Plumbing without an authority rule | Partial |
| BA-C01 AC4 | Wrong company/project access remains denied | Partial |
| BA-C02 AC2 | Complete current Design grant, role and appointment are required | Partial |
| BA-C02 AC3 | Revoked/expired/absent grants and missing appointments deny reads | Partial |
| BA-C02 AC4 | Cross-company Consultant access needs an explicit effective appointment | Partial |
| BA-C02 AC5 | One complete grant supplies every required dimension | Partial |

This is a contract fixture proof, not live JWT, SQL, revocation, lifecycle,
concurrency, migration, child-inheritance, or production authorization proof.

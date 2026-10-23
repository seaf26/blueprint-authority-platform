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
- A valid v2 Design grant converts only when every discipline is Architectural
  or Structural, including a grant with both. Conversion retains every other
  field. Wildcards, mixed supported/unsupported arrays, Mechanical, Electrical,
  Plumbing, and malformed grants reject as a whole.
- Project list/detail share the direct-read complete-grant predicate. An Owner
  grant requires the project's Owner company; a Consultant grant also requires
  the effective Design appointment. Additive HTTP examples bind current source
  facts, safe errors, and pagination context.

## Supported criteria

| Criterion | Evidence | Status |
| --- | --- | --- |
| BA-D01 AC1 | Exact five-discipline v3 taxonomy and source-derived reads; lead/status setup is unmodeled | Partial |
| BA-D01 AC2 | Seven configured MEP child names, including Plumbing, are metadata; navigation/UI is unmodeled | Partial |
| BA-C01 AC4 | Wrong-company and wrong-project reads deny in direct and HTTP examples; no UI/runtime proof | Partial |
| BA-C02 AC2 | Active scoped Owner and appointed Consultant grants permit synthetic reads; no live UI/API acceptance | Partial |
| BA-C02 AC3 | Absent, expired, revoked, wrong-scope, and missing-appointment facts deny; no live record mutation check | Partial |
| BA-C02 AC4 | A revoked current grant disappears on the next fixture page; administrative change/audit trace is unmodeled | Partial |
| BA-C02 AC5 | Multi-grant project/discipline mismatch cannot be combined; other scope and duty rules remain separate | Partial |

These are proposed exact schema and HTTP encodings for Seaf's artifact review.
This is a contract fixture proof, not live JWT, SQL, revocation, lifecycle,
concurrency, migration, child-inheritance, or production authorization proof.

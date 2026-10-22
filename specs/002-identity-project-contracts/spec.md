# Specification: Identity and project contract slice

**Task coverage:** PL-01.1, PL-01.3, PL-01.4A, PL-01.4C.
**Status:** independently verified local slice; Seaf’s exact-artifact review remains pending. Full PL-01 remains In progress.

## Purpose

Define canonical, versioned reference schemas and deterministic synthetic fixtures for the first Identity/Projects contract slice. The contracts provide shared vocabulary for later API and web work; they do not implement authentication, SQL policies, commands, endpoints, or user interfaces.

## Source criteria

- IA-01 v1 and PRJ-01 v1: one-company customer users, distinct Platform Principals, Project-owned owner and creator facts, and source-linked foreign context.
- BA-C01 AC3–4: a dual-appointed consultant retains one company identity; absent scoped access does not disclose another party’s records.
- BA-C02 AC2–5/AC7: grants are effective, scoped and traceable; grants never recombine across company/project/tender/contract/discipline/phase tuples; billing/platform privileges are not construction access.
- BA-C03 AC1–2/AC6: own-contract isolation including list/count/detail/source-reference disclosure; explicitly authorised Owner/Consultant cross-company access; one company’s revoked state does not alter another company’s independent grant.
- BA-C09 AC3–4: Design access requires both an effective Design appointment and matching named-user grant.
- DEC-24: customer login has one company, Platform Operator is a separate principal without automatic project access, and a relevant separation-of-duties denial overrides permissive grants.

## Acceptance boundary

1. The original project-only scope-grant v1 schema remains byte-for-byte represented as a legacy foundation fixture contract; foundation manifest and fixture continue to use it.
2. `scope-grant.schema.json` is the sole canonical v2 grant schema and requires an explicit Company, Project, Tender, or Contract scope plus complete discipline, phase and record-state restrictions. State codes and policy are not selected here.
3. Identity vocabulary represents Company, CustomerUser, PlatformPrincipal, Role, Permission, ScopedGrant, GrantVersion and opaque server-derived Session references without JWT/token design.
4. Project vocabulary keeps business Owner-company identity distinct from creator provenance, separates record/business/settings/projection versions, and references Design/Execution appointments and Contracts/Tenders without owning their models.
5. Fixed synthetic O1/O2, C1, Contractors A/B, P1/P2, K1/K2 data declares current/stale snapshots and source-backed allowed/denied scenarios. It covers matching/absent/expired/revoked/mismatched grants, contractor isolation and filtered list/count, authorised Owner/Execution Consultant cross-company reads, separate Design/Execution appointments, two-part Design access, non-combinable tuples, billing/platform exclusion, stale revocation, independent access and an applicable own-recommendation duty example.
6. The Node validator compiles every declared schema and executes both fixture suites. For read examples it derives limited eligibility and exact visible IDs/counts/source references from grants and foreign facts; mutation examples remain contract-only. It rejects schema-invalid fixtures, duplicate IDs/references, unknown references, parent-scope mismatch, incomplete restriction tuples, stale authority claims, unsafe declared response disclosure, and missing scenario/unresolved-dependency coverage.

## Deliberate non-goals

- JWT package/profile/claims/lifetimes, refresh/revocation and session persistence.
- SQL authorization, grant/account commands, audit persistence, OpenAPI/API/UI behavior, or a production authorization evaluator.
- Appointment/departure/reassignment proposal, entitlement implementation, execution appointment/contract ownership, or any phase workflow.

## Explicit unresolved decisions

- Equality at effective-time boundaries.
- Inheritance/broad scope policy when a scope is not explicitly stated.
- Historical-access and lifecycle/reassignment semantics.
- Project/tender/contract lifecycle codes, record-state vocabulary, and project-setting defaults.

Fixture times are safely inside or outside known ranges so this slice does not silently choose any of those policies.

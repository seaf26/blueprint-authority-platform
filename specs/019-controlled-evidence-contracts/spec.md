# Controlled Evidence contracts

## Brief

- **Task:** PL-01 controlled evidence contract slice (spec019).
- **Owned files:** the spec019 folder; `contracts/schemas/controlled-evidence*.json`; `contracts/fixtures/controlled-evidence.fixture.json`; `contracts/scripts/validate-controlled-evidence*`; narrow aggregate/coverage/README registrations.
- **Current revision:** `597efe1f02816590d3d8af212abd002147079bb8` (accepted base).
- **Source authority:** [BA-C07](https://app.notion.com/p/403364308dec81849f3dcb4a13a21ebc), [BA-D19](https://app.notion.com/p/403364308dec81849f3dcb4a13a21ebc), [BA-M14](https://app.notion.com/p/403364308dec81849f3dcb4a13a21ebc), [BA-M04#3](https://app.notion.com/p/403364308dec81849f3dcb4a13a21ebc), [DEC-25](https://app.notion.com/p/403364308dec81849f3dcb4a13a21ebc), [approved CE-01](https://app.notion.com/p/400364308dec81fc9c2bd04f2d11ff24), and [accepted PL-01 inventory](https://app.notion.com/p/402364308dec81c19880f3956f5a0278).
- **Next dependency:** owner review of the proposed criterion mappings, then runtime storage/auth/provider adapters owned by their business modules.

## Scope

This additive internal contract records immutable project/contract FileVersions by composing the accepted `EvidenceRef` and `ScopeRef` pins. It models issue-time record manifests, original/private source associations, Autodesk derivative/PDF availability, and a private request evaluator. The evaluator accepts only application file/action/asset selectors and resolves session, record authority, grant tuple, version freshness, asset lineage, and conversion facts from trusted fixture facts. Its public result is a closed safe DTO.

The fixture proves synthetic allowed and denied examples for exact-version historical reopening, replacement isolation, rival/revoked/stale/partial authority denial, and review-versus-field-use separation. It emits modeled audit/outbox obligations only where the synthetic evaluation is exercised.

## Non-goals and boundaries

No OpenAPI operation, live API route, storage bucket/key/URL, Autodesk SDK/webhook, signed URL, provider credential, recipient policy, event protocol, cryptographic upload implementation, retention/deletion policy, signature method, production lifetime, or browser revocation guarantee is selected. A successful synthetic decision cannot retract bytes already delivered. Business modules continue to own record membership, issue/revision, approval/signature, field-use and notification semantics.


The slice deliberately requires `ScopeRef.projectId`; company-only evidence and mixed-scope export remain follow-ups. Conversion success only establishes exact asset readiness: it never approves, freezes, releases, or makes a record field-eligible. An unapproved design can still be submitted for review after confirmation with a logged warning; rejected/RR/superseded/unapproved-design/unresolved-Major states remain ineligible for field use.

## Acceptance matrix

| Source criterion | Contract proof in this slice | Remaining boundary |
| --- | --- | --- |
| BA-C07 AC1–AC6 | FileVersion metadata/pins, issue manifests, evaluator, exact availability and negative mutations | live storage/API/auth enforcement |
| BA-D19 AC1–AC5 | original/derivative/PDF lineage and current record-permission checks | Autodesk integration/viewer |
| BA-M14 AC1–AC5 | shop/source-design exact associations, safe availability, field-use distinction | business review state and dashboard |
| BA-M04#3 | unapproved-design confirmation warning is recorded while review submission remains possible | shop submission runtime |
| DEC-25 | private originals, exact derivatives/PDF fallback, current authority | configured formats/provider/data residency |

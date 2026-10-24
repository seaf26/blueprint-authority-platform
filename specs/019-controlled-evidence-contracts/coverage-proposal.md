# Proposed PL-01 coverage additions — Controlled Evidence

This is a proposal only. No entry below is accepted-contract evidence, verified coverage, runtime completion, or owner acceptance. The frozen accepted inventory remains unchanged until owner review and an explicitly reviewed snapshot refresh.

| Source | Proposed evidence/test locator | Limit | Status |
| --- | --- | --- | --- |
| BA-C07 AC1 | `controlled-evidence.fixture.json` `fileVersions`; `validate-controlled-evidence.test.mjs` upload pin test | synthetic metadata and server-time facts only | proposed / awaiting owner review |
| BA-C07 AC2–AC3 | `issuedManifests`; historical-manifest/replacement mutation tests | no business-module issue runtime | proposed / awaiting owner review |
| BA-C07 AC4 | `evaluatePrivateAccess`; denied safe DTO tests | no API route/browser enforcement | proposed / awaiting owner review |
| BA-C07 AC5 | FileVersion `evidenceRef` and immutable-identity tests | no storage object implementation | proposed / awaiting owner review |
| BA-C07 AC6 | trusted session/grant tuples and stale/revoked/cache decision tests | no token/link provider implementation | proposed / awaiting owner review |
| BA-D19 AC1–AC5 | conversion facts, requested-view readiness and wrong-source/late-result tests | no Autodesk adapter/webhook/viewer | proposed / awaiting owner review |
| BA-M14 AC1–AC5 | shop/design source links, review access and field-use distinction tests | no dashboard or shop workflow runtime | proposed / awaiting owner review |
| BA-M04#3 | `shopSubmissionCases` unapproved-design confirmation warning assertion | does not issue a real shop submission | proposed / awaiting owner review |
| DEC-25 | exact source/derivative/PDF lineage plus current permission tests | formats, data residency, costs and provider capability unselected | proposed / awaiting owner review |

## Relationship mappings

- `EvidenceRef` from `workflow-common/v1` is retained verbatim inside every Controlled Evidence FileVersion and issued-manifest member.
- `ScopeRef` remains project-required through that composition; the fixture rejects company-only source scope.
- FileVersion ownership points to the exact business record version; source design, shop drawing, transmittal, tender package, bid, IR and IPC examples remain synthetic references owned by their respective modules.
- Access evaluation consumes trusted current facts only. Public requests cannot carry grant, session, provider, storage, policy, record-state, conversion, or authorization evidence.
- The proposed mapping must be reviewed before adding an `evidence` entry or changing any `contractCoverage` value in `contracts/coverage/pl-01-coverage.json`.

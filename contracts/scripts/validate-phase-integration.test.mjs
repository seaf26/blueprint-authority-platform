import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { compareOpenApiDocuments, validatePhaseIntegration } from "./validate-phase-integration.mjs";

const fixture = () => JSON.parse(readFileSync(new URL("../fixtures/phase-integration.fixture.json", import.meta.url), "utf8"));
const errorsFor = (mutate) => {
  const candidate = fixture();
  mutate(candidate);
  return validatePhaseIntegration({ overrideFixture: candidate });
};

test("the joined all-five phase lineage validates", () => {
  assert.deepEqual(validatePhaseIntegration(), []);
});

test("integration refuses broken producer, scope, company, version, authority, and evidence bindings", () => {
  for (const [label, mutate] of [
    ["wrong project", (f) => { f.tender.projectId = "project-rival"; }],
    ["wrong company", (f) => { f.contract.contractorCompanyId = f.companies.consultant.id; }],
    ["wrong contract", (f) => { f.site.contractId = "contract-rival"; }],
    ["wrong discipline", (f) => { f.design.freezes[4].discipline = "Architectural"; }],
    ["missing phase ref", (f) => { f.design.freezes.pop(); }],
    ["business version", (f) => { f.contract.acceptedLoaRef.businessVersion += 1; }],
    ["forged parent", (f) => { f.site.handover.contractRef.recordId = "contract-rival"; }],
    ["revoked authority", (f) => { f.authority.grants.site.status = "revoked"; }],
    ["foreign source", (f) => { f.payments.siteEvidence.owningBusinessVersion.recordId = "forged-site-decision"; }],
    ["mismatched evidence", (f) => { f.tender.acceptanceEvidence.checksumSha256 = "f".repeat(64); }],
    ["missing authoritative Penalties rule", (f) => { f.penalties.suppliedRulesVersions = []; }],
    ["wrong issued Penalties file", (f) => { f.penalties.suppliedRulesVersions[0].issuedFileVersionId = "foreign"; }],
  ]) {
    assert.match(errorsFor(mutate).join("\n"), /integration\//, label);
  }
});

test("integration protects programme, inspection, payment, closeout, retry and transport decisions", () => {
  for (const [label, mutate] of [
    ["programme pending", (f) => { f.site.programme.state = "missing"; }],
    ["B warning", (f) => { f.site.inspections[1].warnings = []; }],
    ["C automatic NCR", (f) => { f.site.inspections[2].ncrRef = { recordId: "ncr-automatic" }; }],
    ["D linked NCR", (f) => { delete f.site.inspections[3].ncrRef; }],
    ["RE clock", (f) => { f.payments.reCertification.clockOrigin = "owner-approval"; }],
    ["bank verified", (f) => { f.payments.installments[0].bankVerified = false; }],
    ["penalty nonblocking", (f) => { f.payments.penalty.disputedBlocksUndisputed = true; }],
    ["separate ledgers", (f) => { f.payments.ledgers.consultant = f.payments.ledgers.subscriptions; }],
    ["SoD denial", (f) => { f.authority.sodDenied = false; }],
    ["retry identity", (f) => { f.payments.reCertification.retry.eventId = "new-event"; }],
    ["storage disclosure", (f) => { f.publicProjection.objectKey = "private/key"; }],
  ]) {
    assert.match(errorsFor(mutate).join("\n"), /integration\//, label);
  }
});

test("integration rejects private event projection", () => {
  assert.match(errorsFor((f) => { f.publicProjection.eventV2 = structuredClone(f.internalEventV2); }).join("\n"), /integration\/(schema\/publicProjection|transport)/);
});

test("aggregate comparison fails a deliberately missing phase operation or duplicate operation ID", () => {
  const operation = (id) => ({ operationId: id, responses: { "200": { description: "ok" } } });
  const root = { security: [{ BearerAuth: [] }], paths: {
    "/api/v1/health": { get: operation("getHealth") },
    "/api/v1/me": { get: operation("getCurrentUser") },
    "/api/v1/projects": { get: operation("listPermittedProjects") },
    "/api/v1/projects/{projectId}": { get: operation("getPermittedProject") },
    "/site/inspection-requests": { post: operation("submitInspectionRequest") },
  } };
  const phase = { paths: { "/site/inspection-requests": { post: operation("submitInspectionRequest") } } };
  const documents = new Map([["openapi/v1.yaml", root], ["openapi/phases/site.yaml", phase]]);
  assert.deepEqual(compareOpenApiDocuments(documents), []);
  delete root.paths["/site/inspection-requests"];
  assert.match(compareOpenApiDocuments(documents).join("\n"), /aggregate missing POST \/site\/inspection-requests/);
  root.paths["/site/inspection-requests"] = { post: operation("getCurrentUser") };
  assert.match(compareOpenApiDocuments(documents).join("\n"), /duplicate operationId getCurrentUser/);
});

test("integration binds actual Tender producer facts rather than a green handoff summary", () => {
  const source = JSON.parse(readFileSync(new URL("../fixtures/tender.fixture.json", import.meta.url), "utf8"));
  source.facts.handoff.acceptedLoaRef.businessVersion += 1;
  assert.match(validatePhaseIntegration({ overrideTenderSource: source }).join("\n"), /integration\/tender: accepted committed handoff/);
  source.facts.handoff.acceptedLoaRef.businessVersion -= 1;
  source.facts.loaAcceptance.evidenceRef.objectVersionId = "forged-object-version";
  assert.match(validatePhaseIntegration({ overrideTenderSource: source }).join("\n"), /integration\/tender: accepted committed handoff/);
});

test("Site outputs are consumed by exact Payments selectors, quantity state, conditions and original evidence", () => {
  for (const [label, mutate] of [
    ["decision ref", (f) => { f.payments.claims[0].operativeDecisionRef.businessVersion += 1; }],
    ["quantity ref", (f) => { f.payments.claims[0].acceptedQuantityRef.recordId = "foreign"; }],
    ["work item", (f) => { f.payments.claims[1].workItemRef = "other-work"; }],
    ["B conditions", (f) => { f.payments.claims[1].gradeConditions = []; }],
    ["photo owner", (f) => { f.payments.claims[0].evidenceRefs[1].owningBusinessVersion.recordId = "foreign"; }],
    ["photo object pin", (f) => { f.payments.claims[0].evidenceRefs[1].objectVersionId = "forged"; }],
    ["previously consumed", (f) => { f.payments.previousConsumption[0].consumedQuantity = 1; }],
    ["producer event", (f) => { f.site.sourceEvents[0].payload.result.businessVersion += 1; }],
    ["event pin", (f) => { f.internalEventV2.payload.evidenceRefs[1].checksumSha256 = "f".repeat(64); }],
  ]) assert.match(errorsFor(mutate).join("\n"), /integration\//, label);
});

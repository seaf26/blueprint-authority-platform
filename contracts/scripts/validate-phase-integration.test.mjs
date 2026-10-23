import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { validatePhaseIntegration } from "./validate-phase-integration.mjs";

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
    ["business version", (f) => { f.contract.acceptedLoaRef.businessVersion = 2; }],
    ["forged parent", (f) => { f.site.handover.contractRef.recordId = "contract-rival"; }],
    ["revoked authority", (f) => { f.authority.grants.site.status = "revoked"; }],
    ["foreign source", (f) => { f.payments.siteEvidence.owningBusinessVersion.recordId = "forged-site-decision"; }],
    ["mismatched evidence", (f) => { f.tender.acceptanceEvidence.checksumSha256 = "f".repeat(64); }],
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

test("aggregate API validation rejects a duplicate operation id and private event projection", () => {
  assert.match(errorsFor((f) => { f.openApi.operationIds.site = f.openApi.operationIds.tender; }).join("\n"), /integration\/openapi/);
  assert.match(errorsFor((f) => { f.publicProjection.eventV2 = structuredClone(f.internalEventV2); }).join("\n"), /integration\/transport/);
});

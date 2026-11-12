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
    ["wrong member company", (f) => { f.authority.users.find((u) => u.id === f.authority.grants.site.userId).companyId = f.companies.owner.id; }],
    ["expired appointment", (f) => { f.authority.appointments.execution.effectiveUntil = "2026-01-01T00:00:00+02:00"; }],
    ["wrong contract", (f) => { f.site.contractId = "contract-rival"; }],
    ["wrong field source", (f) => { f.contract.fieldRegister[0].sourceDesignRef.businessVersion += 1; }],
    ["invented SLA", (f) => { f.site.slaHours.standard = 12; }],
    ["wrong discipline", (f) => { f.design.freezes[4].discipline = "Architectural"; }],
    ["missing phase ref", (f) => { f.design.freezes.pop(); }],
    ["business version", (f) => { f.contract.acceptedLoaRef.businessVersion += 1; }],
    ["forged parent", (f) => { f.site.handover.contractRef.recordId = "contract-rival"; }],
    ["wrong handover signer", (f) => { f.contract.handover.signatures[2].actorId = "other-re"; }],
    ["wrong handover revision", (f) => { f.site.handover.signers[0].handoverVersion += 1; }],
    ["revoked authority", (f) => { f.authority.grants.site.status = "revoked"; }],
    ["foreign source", (f) => { f.payments.siteEvidence.owningBusinessVersion.recordId = "forged-site-decision"; }],
    ["mismatched evidence", (f) => { f.tender.acceptanceEvidence.checksumSha256 = "f".repeat(64); }],
    ["missing authoritative Penalties rule", (f) => { f.penalties.suppliedRulesVersions = []; }],
    ["wrong issued Penalties file", (f) => { f.penalties.suppliedRulesVersions[0].issuedFileVersionId = "foreign"; }],
  ]) {
    assert.match(errorsFor(mutate).join("\n"), /integration\//, label);
  }
});

test("penalty-rule provenance admits only an exact non-financial issued-record mapping", () => {
  for (const [label, mutate] of [
    ["unmapped rule-version reference", (f) => { delete f.tender.penaltyRulesMapping.rulesVersionRef; }],
    ["formula", (f) => { f.penalties.suppliedRulesVersions[0].formula = "rate * delay"; }],
    ["money", (f) => { f.tender.penaltyRulesMapping.amountMinor = 1; }],
    ["approval", (f) => { f.penalties.suppliedRulesVersions[0].approval = "approved"; }],
    ["ledger entry", (f) => { f.penalties.suppliedRulesVersions[0].ledgerEntryId = "synthetic-ledger-entry"; }],
    ["payment eligibility", (f) => { f.tender.penaltyRulesMapping.paymentEligibility = "blocked"; }],
  ]) {
    assert.match(errorsFor(mutate).join("\n"), /integration\/schema/, label);
  }
});

test("penalty-rule provenance rejects stale package versions and every mismatched immutable pin", () => {
  for (const [label, mutate] of [
    ["stale package version", (f) => { f.tender.penaltyRulesMapping.packageRef.businessVersion += 1; }],
    ["stale rules version", (f) => { f.contract.penaltyRulesRef.businessVersion += 1; }],
    ["checksum", (f) => { f.penalties.suppliedRulesVersions[0].issuedEvidence.checksumSha256 = "f".repeat(64); }],
    ["file owner", (f) => { f.penalties.suppliedRulesVersions[0].issuedEvidence.owningBusinessVersion.businessVersion += 1; }],
  ]) {
    assert.match(errorsFor(mutate).join("\n"), /integration\/tender: original issued penalty evidence and supplied Penalties rules mapping required/, label);
  }
});

test("integration protects programme, inspection, payment, closeout, retry and transport decisions", () => {
  for (const [label, mutate] of [
    ["programme pending", (f) => { f.site.programme.state = "missing"; }],
    ["B warning", (f) => { f.site.inspections[1].warnings = []; }],
    ["C automatic NCR", (f) => { f.site.inspections[2].ncrRef = { recordId: "ncr-automatic" }; }],
    ["D linked NCR", (f) => { delete f.site.inspections[3].ncrRef; }],
    ["RE clock", (f) => { f.payments.reCertification.clockOrigin = "owner-approval"; }],
    ["missing QS source", (f) => { f.payments.ipc.reDecision.qsRef.businessVersion += 1; }],
    ["changed Owner source", (f) => { f.payments.ipc.ownerDecision.reRef.recordId = "foreign"; }],
    ["bank verified", (f) => { f.payments.installments[0].bankVerified = false; }],
    ["duplicate bank reference", (f) => { f.payments.bankTransfers[1].reference = f.payments.bankTransfers[0].reference; }],
    ["unverified bank source", (f) => { f.payments.bankTransfers[0].verified = false; }],
    ["partial status forged", (f) => { f.payments.installments[0].status = "full"; }],
    ["penalty nonblocking", (f) => { f.payments.penalty.disputedBlocksUndisputed = true; }],
    ["separate ledgers", (f) => { f.payments.ledgers.consultant = f.payments.ledgers.subscriptions; }],
    ["final signer version", (f) => { f.payments.finalAccount.signatures[1].businessVersion += 1; }],
    ["unsettled final balance", (f) => { f.payments.finalAccount.state = "complete"; }],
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
  const operation = (id, security) => ({ operationId: id, responses: { "200": { description: "ok" } }, ...(security === undefined ? {} : { security }) });
  const root = { security: [{ BearerAuth: [] }], paths: {
    "/api/v1/health": { get: operation("getHealth") },
    "/api/v1/me": { get: operation("getCurrentUser") },
    "/api/v1/me/password": { post: operation("changeCurrentUserPassword") },
    "/api/v1/projects": { get: operation("listPermittedProjects"), post: operation("createProject") },
    "/api/v1/projects/{projectId}": { get: operation("getPermittedProject") },
    "/api/v1/projects/{projectId}/settings/regional": { put: operation("setProjectRegionalSettings") },
    "/api/v1/projects/{projectId}/evidence/{fileVersionId}/content": { get: operation("streamExactScopedEvidenceFileVersion") },
    "/api/v1/billing/subscription": { get: operation("readCompanySubscription") },
    "/api/v1/billing/subscription/paymob/callback": { post: operation("receivePaymobCompanySubscriptionCallback", []) },
    "/api/v1/platform/tender-setup-authorities": { post: operation("issuePlatformTenderSetupAuthority") },
    "/api/v1/platform/tender-setup-authorities/{grantId}:revoke": { post: operation("revokePlatformTenderSetupAuthority") },
    "/api/v1/site/inspection-requests": { post: operation("submitInspectionRequest") },
  } };
  const phase = { paths: { "/site/inspection-requests": { post: operation("submitInspectionRequest") } } };
  const accessDelegation = { paths: {
    "/api/v1/platform/tender-setup-authorities": { post: operation("issuePlatformTenderSetupAuthority") },
    "/api/v1/platform/tender-setup-authorities/{grantId}:revoke": { post: operation("revokePlatformTenderSetupAuthority") },
  } };
  const documents = new Map([["openapi/v1.yaml", root], ["openapi/access-delegation.yaml", accessDelegation], ["openapi/phases/site.yaml", phase]]);
  root.paths["/api/v1/site/inspection-requests"].post.requestBody = {
    required: true,
    content: { "application/json": { schema: { type: "object", properties: { commandId: { type: "string" } } } } },
  };
  phase.paths["/site/inspection-requests"].post.requestBody = {
    content: { "application/json": { schema: { properties: { commandId: { type: "string" } }, type: "object" } } },
    required: true,
  };
  assert.deepEqual(compareOpenApiDocuments(documents), []);
  delete root.paths["/api/v1/site/inspection-requests"];
  assert.match(compareOpenApiDocuments(documents).join("\n"), /aggregate missing POST \/api\/v1\/site\/inspection-requests/);
  root.paths["/api/v1/site/inspection-requests"] = { post: operation("getCurrentUser") };
  assert.match(compareOpenApiDocuments(documents).join("\n"), /duplicate operationId getCurrentUser/);
});

test("aggregate registers the public Paymob HMAC callback without requiring a user Bearer token", () => {
  const operation = (id, security) => ({ operationId: id, responses: { "200": { description: "ok" } }, ...(security === undefined ? {} : { security }) });
  const root = { security: [{ BearerAuth: [] }], paths: {
    "/api/v1/health": { get: operation("getHealth") },
    "/api/v1/me": { get: operation("getCurrentUser") },
    "/api/v1/me/password": { post: operation("changeCurrentUserPassword") },
    "/api/v1/projects": { get: operation("listPermittedProjects"), post: operation("createProject") },
    "/api/v1/projects/{projectId}": { get: operation("getPermittedProject") },
    "/api/v1/projects/{projectId}/settings/regional": { put: operation("setProjectRegionalSettings") },
    "/api/v1/projects/{projectId}/evidence/{fileVersionId}/content": { get: operation("streamExactScopedEvidenceFileVersion") },
    "/api/v1/billing/subscription": { get: operation("readCompanySubscription") },
    "/api/v1/billing/subscription/paymob/callback": { post: operation("receivePaymobCompanySubscriptionCallback", []) },
    "/api/v1/platform/tender-setup-authorities": { post: operation("issuePlatformTenderSetupAuthority") },
    "/api/v1/platform/tender-setup-authorities/{grantId}:revoke": { post: operation("revokePlatformTenderSetupAuthority") },
    "/api/v1/site/inspection-requests": { post: operation("submitInspectionRequest") },
  } };
  const phase = { paths: { "/site/inspection-requests": { post: operation("submitInspectionRequest") } } };
  const accessDelegation = { paths: {
    "/api/v1/platform/tender-setup-authorities": { post: operation("issuePlatformTenderSetupAuthority") },
    "/api/v1/platform/tender-setup-authorities/{grantId}:revoke": { post: operation("revokePlatformTenderSetupAuthority") },
  } };
  const documents = new Map([["openapi/v1.yaml", root], ["openapi/access-delegation.yaml", accessDelegation], ["openapi/phases/site.yaml", phase]]);

  assert.deepEqual(compareOpenApiDocuments(documents), []);

  delete root.paths["/api/v1/billing/subscription/paymob/callback"].post.security;
  assert.match(compareOpenApiDocuments(documents).join("\n"), /public HMAC callback must explicitly disable BearerAuth/);
});

test("integration binds actual Tender producer facts rather than a green handoff summary", () => {
  const source = JSON.parse(readFileSync(new URL("../fixtures/tender.fixture.json", import.meta.url), "utf8"));
  source.facts.handoff.acceptedLoaRef.businessVersion += 1;
  assert.match(validatePhaseIntegration({ overrideTenderSource: source }).join("\n"), /integration\/tender: accepted committed handoff/);
  source.facts.handoff.acceptedLoaRef.businessVersion -= 1;
  source.facts.loaAcceptance.evidenceRef.objectVersionId = "forged-object-version";
  assert.match(validatePhaseIntegration({ overrideTenderSource: source }).join("\n"), /integration\/tender: accepted committed handoff/);
});

test("post-freeze Design output supplies all six original revisions to the connected Tender publication", () => {
  const design = JSON.parse(readFileSync(new URL("../fixtures/design.fixture.json", import.meta.url), "utf8"));
  design.facts.freezeResults[0].frozenPackage.includedRevisions[1].sourceEvidence.objectVersionId = "forged-object-version";
  assert.match(validatePhaseIntegration({ overrideDesignSource: design }).join("\n"), /integration\/design: all original drawing revisions and pins/);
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

test("aggregate integration gate runs the Payments and closeout contract validator", () => {
  const errors = validatePhaseIntegration({ overridePaymentsSource: { fixtureId: null } });
  assert.match(errors.join("\n"), /integration\/payments-closeout:.*fixtureId/);
});

test("aggregate integration gate runs the Contracts phase validator", () => {
  const errors = validatePhaseIntegration({ overrideContractsSource: { fixtureId: null } });
  assert.match(errors.join("\n"), /integration\/contracts-phase:.*fixtureId/);
});

test("Tender to Contracts handoff preserves the exact awarded bid option and team evidence", () => {
  for (const mutate of [
    (f) => { f.contract.awardHandoff.bidRef.businessVersion += 1; },
    (f) => { f.contract.awardHandoff.teamMembers[0].cvFileVersionId = "foreign-cv-version"; },
  ]) {
    assert.match(errorsFor(mutate).join("\n"), /integration\/contracts: exact awarded Tender bid and team handoff/);
  }
});

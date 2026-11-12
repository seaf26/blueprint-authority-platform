import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import test from "node:test";

import { validateContractsPhase } from "./validate-contracts-phase.mjs";

const fixturePath = new URL("../fixtures/contracts-phase.fixture.json", import.meta.url);
const fixture = () => JSON.parse(readFileSync(fixturePath, "utf8"));
const errorsFor = (change) => {
  const candidate = fixture();
  change(candidate);
  return validateContractsPhase({ overrideFixture: candidate });
};

test("contracts phase exposes a deterministic validator", async () => {
  let validator;
  try {
    validator = await import("./validate-contracts-phase.mjs");
  } catch (error) {
    assert.fail(`contracts phase validator is absent: ${error.code ?? error.message}`);
  }
  assert.equal(typeof validator.validateContractsPhase, "function");
});

test("deferred Tender award handoff is not an active Contracts API schema", () => {
  const contractSchema = JSON.parse(readFileSync(new URL("../schemas/contracts-phase-contracts.schema.json", import.meta.url), "utf8"));
  const handoffSchema = contractSchema.$defs.TenderAwardHandoff;
  const openApi = readFileSync(new URL("../openapi/phases/contracts-phase.yaml", import.meta.url), "utf8");

  assert.ok(handoffSchema);
  assert.equal(handoffSchema.properties.base_value_minor, undefined);
  assert.equal(handoffSchema.required.includes("base_value_minor"), false);
  assert.doesNotMatch(openApi, /TenderAwardHandoff|tender-award-handoff/i);
});

test("Contracts fixture preserves exact Tender award and team references without replacing the base bid", () => {
  assert.deepEqual(validateContractsPhase(), []);
  for (const mutate of [
    (f) => { f.facts.tenderAwardHandoffs[0].bidVersion += 1; },
    (f) => { f.facts.tenderAwardHandoffs[0].packageVersion += 1; },
    (f) => { f.facts.tenderAwardHandoffs[0].teamMembers[0].cvVersion += 1; },
    (f) => { delete f.facts.tenderAwardHandoffs[0].alternativeId; },
  ]) assert.notDeepEqual(errorsFor(mutate), []);
  const base = fixture().facts.tenderAwardHandoffs[0];
  assert.equal(base.optionType, "alternative");
  assert.equal(base.bidVersion, base.baseBidVersion);
  assert.equal(Object.hasOwn(base, "baseValueMinor"), false);
});

test("contracts phase accepts the supplied authoritative candidate", () => {
  assert.deepEqual(validateContractsPhase(), []);
});

test("M-04 retains the legacy approval fixture while exposing the runtime submit/review and exact private preview contract", () => {
  const candidate = fixture();
  const programme = candidate.facts.programme;
  const contractSchema = JSON.parse(readFileSync(new URL("../schemas/contracts-phase-contracts.schema.json", import.meta.url), "utf8"));
  const actions = contractSchema.$defs.ContractCommand.properties.action.enum;

  assert.ok(actions.includes("programme.approve"));
  assert.ok(actions.includes("programme.submit"));
  assert.ok(actions.includes("programme.review"));
  assert.deepEqual(programme.runtimeCompatibility.legacyApproval, { action: "programme.approve", mapsToReviewDecision: "approve" });
  assert.deepEqual(programme.runtimeCompatibility.sourcePreview, {
    contractId: programme.contractRef.recordId,
    programmeId: programme.ref.recordId,
    businessVersion: programme.ref.businessVersion,
    fileVersionId: programme.sourceEvidence.fileVersionId,
    privateNoStore: true,
  });
  assert.deepEqual(validateContractsPhase(), []);
});

test("M-04 rejects a guessed or cross-revision private source preview target", () => {
  for (const mutate of [
    (candidate) => { candidate.facts.programme.runtimeCompatibility.sourcePreview.fileVersionId = "80000000-0000-0000-0000-000000000202"; },
    (candidate) => { candidate.facts.programme.runtimeCompatibility.sourcePreview.businessVersion += 1; },
    (candidate) => { candidate.facts.programme.runtimeCompatibility.sourcePreview.contractId = "50000000-0000-0000-0000-000000000002"; },
    (candidate) => { candidate.facts.programme.runtimeCompatibility.sourcePreview.privateNoStore = false; },
  ]) assert.notDeepEqual(errorsFor(mutate), []);
});

test("contracts phase consumes the project-scoped Design revision and exact approved handoff", () => {
  const candidate = fixture();
  const design = candidate.facts.designRevisions[1];
  const shop = candidate.facts.shops[2];
  assert.equal(design.ref.recordType, "design.drawing-revision");
  assert.equal(design.scope.projectId, candidate.facts.projects[0].projectId);
  assert.equal(design.scope.companyId, candidate.facts.projects[0].designConsultantCompanyId);
  assert.equal(Object.hasOwn(design.scope, "contractId"), false);
  assert.equal(design.currentRevision.sourceEvidence.scope.companyId, design.scope.companyId);
  assert.equal(shop.designRevisionId, design.approvedHandoff.revision.revisionId);
  assert.equal(design.approvedHandoff.revision.fileVersionId, design.currentRevision.sourceEvidence.fileVersionId);
  assert.deepEqual(validateContractsPhase({ overrideFixture: candidate }), []);
});

test("contracts phase rejects altered Design source identity and approval history", () => {
  const approvedId = "CP-APPROVED-SHOP-DECISION";
  for (const change of [
    (candidate) => { candidate.facts.designRevisions[1].scope.projectId = "20000000-0000-4000-8000-000000000099"; },
    (candidate) => { candidate.facts.designRevisions[1].scope.companyId = candidate.facts.projects[0].ownerCompanyId; },
    (candidate) => { const design = candidate.facts.designRevisions[1]; design.scope.contractId = candidate.facts.contracts[0].scope.contractId; design.currentRevision.sourceEvidence.scope.contractId = design.scope.contractId; candidate.facts.fileVersions.find((item) => item.fileVersionId === design.currentRevision.sourceEvidence.fileVersionId).scope.contractId = design.scope.contractId; },
    (candidate) => { candidate.facts.designRevisions[1].currentRevision.sourceEvidence.scope.companyId = candidate.facts.projects[0].ownerCompanyId; },
    (candidate) => { candidate.facts.designRevisions[1].currentRevision.sourceEvidence.checksumSha256 = "f".repeat(64); },
    (candidate) => { candidate.facts.designRevisions[1].currentRevision.revisionId = candidate.facts.designRevisions[0].currentRevision.revisionId; },
    (candidate) => { candidate.facts.designRevisions[1].ref.businessVersion = 8; },
    (candidate) => { candidate.facts.designRevisions[1].state = "pending-ceo-approval"; },
    (candidate) => { candidate.facts.designRevisions[1].approvedHandoff.technicalSignerId = "50000000-0000-4000-8000-000000000099"; },
    (candidate) => { candidate.facts.designRevisions[1].designDecisionActorIds.pop(); },
    (candidate) => { candidate.facts.designRevisions[1].approvedHandoff.revision.fileVersionId = candidate.facts.designRevisions[0].currentRevision.sourceEvidence.fileVersionId; }
  ]) assert.ok(errorsFor(change).some((error) => error.includes(`${approvedId}: derived outcome is denied`)));
});

test("contracts phase rejects swapped Design revision and foreign shop contract association", () => {
  const approvedId = "CP-APPROVED-SHOP-DECISION";
  for (const change of [
    (candidate) => { candidate.facts.shops[2].designRevision = structuredClone(candidate.facts.designRevisions[0].ref); },
    (candidate) => { candidate.transitions.find((item) => item.id === approvedId).command.designRevisionId = candidate.facts.designRevisions[0].currentRevision.revisionId; },
    (candidate) => { candidate.facts.shops[2].contractRef = structuredClone(candidate.facts.contracts[1].ref); },
    (candidate) => { candidate.facts.shops[2].scope.contractId = candidate.facts.contracts[1].scope.contractId; }
  ]) assert.ok(errorsFor(change).some((error) => error.includes(`${approvedId}: derived outcome is denied`)));
});

test("contracts phase rejects either Design decision actor as the dependent shop reviewer", () => {
  for (const designActorId of fixture().facts.designRevisions[1].designDecisionActorIds) {
    assert.ok(errorsFor((candidate) => {
      const reviewerGrant = candidate.facts.grants.find((item) => item.grantId === "91000000-0000-0000-0000-000000000005");
      reviewerGrant.actorId = designActorId;
      candidate.facts.executionAppointments[0].assignedReviewers[0].actorId = designActorId;
    }).some((error) => error.includes("CP-APPROVED-SHOP-DECISION: derived outcome is denied")));
  }
});

test("contracts phase refuses a wrong-company or stale same-version signer", () => {
  for (const change of [
    (candidate) => { candidate.facts.contracts[0].signatures[0].companyId = "20000000-0000-0000-0000-000000000099"; },
    (candidate) => { candidate.facts.contracts[0].signatures[1].businessVersion = 1; },
    (candidate) => { candidate.facts.contracts[0].signatures[1].actorId = candidate.facts.contracts[0].signatures[0].actorId; candidate.facts.grants.find((item) => item.grantId.endsWith("009")).actorId = candidate.facts.contracts[0].signatures[0].actorId; },
    (candidate) => { candidate.transitions.find((item) => item.id === "CP-SAME-VERSION-SIGNATURES").command.command.expectedConcurrencyVersion = 1; }
  ]) assert.ok(errorsFor(change).some((error) => error.includes("derived outcome is denied")));
});

test("contracts phase binds signature, activation and submission to the correct current role", () => {
  for (const change of [
    (candidate) => { candidate.transitions.find((item) => item.id === "CP-SAME-VERSION-SIGNATURES").command.grantId = "91000000-0000-0000-0000-000000000009"; candidate.facts.contracts[0].signatures[1].actorId = "90000000-0000-0000-0000-000000000099"; },
    (candidate) => { candidate.transitions.find((item) => item.id === "CP-HANDOVER-UNLOCKS-WITH-PENDING-PROGRAMME").command.grantId = "91000000-0000-0000-0000-000000000003"; },
    (candidate) => { candidate.facts.grants.find((item) => item.grantId.endsWith("004")).companyId = "30000000-0000-0000-0000-000000000002"; },
    (candidate) => { candidate.facts.contracts[0].signedTermsEvidenceRefs = []; }
  ]) assert.ok(errorsFor(change).length > 0);
});

test("contracts phase accepts distinct home companies and rejects a mismatched one", () => {
  const valid = fixture();
  assert.notEqual(valid.facts.grants[1].companyId, valid.facts.contracts[0].awardedCompanyId);
  assert.notEqual(valid.facts.executionAppointments[0].companyId, valid.facts.contracts[0].awardedCompanyId);
  assert.deepEqual(validateContractsPhase(), []);
  assert.deepEqual(errorsFor((candidate) => {
    candidate.facts.grants.find((item) => item.grantId.endsWith("010")).scope.companyId = "40000000-0000-0000-0000-000000000099";
  }), []);
  assert.ok(errorsFor((candidate) => {
    candidate.facts.grants.find((item) => item.grantId.endsWith("010")).companyId = candidate.facts.contracts[0].awardedCompanyId;
  }).some((error) => error.includes("CP-HANDOVER-UNLOCKS-WITH-PENDING-PROGRAMME: derived outcome is denied")));
  assert.ok(errorsFor((candidate) => {
    candidate.facts.executionAppointments[0].companyId = "40000000-0000-0000-0000-000000000099";
  }).some((error) => error.includes("CP-HANDOVER-UNLOCKS-WITH-PENDING-PROGRAMME: derived outcome is denied")));
  assert.ok(errorsFor((candidate) => {
    candidate.facts.executionAppointments[0].effectiveDate = "2026-10-24";
  }).some((error) => error.includes("CP-HANDOVER-UNLOCKS-WITH-PENDING-PROGRAMME: derived outcome is denied")));
});

test("contracts phase denies a revoked actor's completed private retry", () => {
  assert.ok(errorsFor((candidate) => {
    candidate.facts.grants.find((item) => item.grantId.endsWith("013")).status = "revoked";
  }).some((error) => error.includes("CP-IDENTICAL-RETRY: derived outcome is denied")));
});

test("contracts phase requires exact inherited award facts or an explicitly reviewed difference", () => {
  assert.ok(errorsFor((candidate) => {
    candidate.facts.loaAcceptances.find((item) => item.ref.recordId.endsWith("003")).accepted = false;
  }).some((error) => error.includes("CP-LOA-DRAFT: derived outcome is denied")));
  assert.ok(errorsFor((candidate) => { candidate.facts.contracts[2].awardValueMinor++; }).some((error) => error.includes("accepted LOA inheritance is not exact")));
  assert.deepEqual(errorsFor((candidate) => {
    candidate.facts.contracts[2].awardValueMinor++;
    candidate.facts.contracts[2].recordedDifferences.push({ field: "awardValueMinor", sourceValue: "20000000", revisedValue: "20000001", reason: "Both parties reviewed changed value", ownerReviewedBy: "90000000-0000-0000-0000-000000000014", contractorReviewedBy: "90000000-0000-0000-0000-000000000015" });
  }), []);
});

test("draft creation binds public source selectors to accepted LOA and controlled terms", () => {
  const draftId = "CP-LOA-DRAFT";
  for (const change of [
    (candidate) => { candidate.transitions.find((item) => item.id === draftId).command.acceptedLoaRevision.businessVersion = 2; },
    (candidate) => { candidate.transitions.find((item) => item.id === draftId).command.acceptedLoaRevision.recordId = candidate.facts.contracts[0].acceptedLoa.recordId; },
    (candidate) => { candidate.transitions.find((item) => item.id === draftId).command.termsFileVersionId = candidate.facts.contracts[0].signedTermsEvidenceRefs[0].fileVersionId; }
  ]) assert.ok(errorsFor(change).some((error) => error.includes(`${draftId}: derived outcome is denied`)));
  for (const field of ["acceptedLoaRevision", "termsFileVersionId"]) assert.ok(errorsFor((candidate) => {
    delete candidate.transitions.find((item) => item.id === draftId).command[field];
  }).some((error) => error.includes(`must have required property '${field}'`)));
  assert.ok(errorsFor((candidate) => {
    candidate.transitions.find((item) => item.id === "CP-IDENTICAL-RETRY").command.termsFileVersionId = candidate.facts.contracts[0].signedTermsEvidenceRefs[0].fileVersionId;
  }).some((error) => error.includes("CP-IDENTICAL-RETRY: derived outcome is denied")));
});

test("contracts phase binds appointment, shop revision, handover revision and controlled files", () => {
  for (const change of [
    (candidate) => { candidate.facts.executionAppointments[0].status = "revoked"; },
    (candidate) => { candidate.facts.shopAssignments[1].shopRevision.businessVersion = 2; },
    (candidate) => { candidate.facts.shops[2].sourceEvidence.checksumSha256 = "f".repeat(64); },
    (candidate) => { candidate.transitions.find((item) => item.id === "CP-APPROVED-SHOP-DECISION").command.command.evidenceRefs[0].objectVersionId = "object.shop.alpha.latest"; },
    (candidate) => { candidate.transitions.find((item) => item.id === "CP-HANDOVER-UNLOCKS-WITH-PENDING-PROGRAMME").command.command.evidenceRefs = []; }
  ]) assert.notDeepEqual(errorsFor(change), []);
});

test("site activation requires the exact authoritative handover selector and signatures", () => {
  const activationId = "CP-HANDOVER-UNLOCKS-WITH-PENDING-PROGRAMME";
  const baseline = fixture();
  assert.equal(baseline.facts.programme.status, "PendingApproval");
  assert.deepEqual(validateContractsPhase(), []);
  for (const change of [
    (candidate) => { candidate.transitions.find((item) => item.id === activationId).command.handoverRevision.recordId = "70000000-0000-0000-0000-000000000099"; },
    (candidate) => { candidate.transitions.find((item) => item.id === activationId).command.handoverRevision.businessVersion = 2; },
    (candidate) => { candidate.transitions.find((item) => item.id === activationId).command.handoverRevision = structuredClone(candidate.facts.contracts[1].requiredHandoverRef); },
    (candidate) => { candidate.facts.contracts[0].requiredHandoverRef.businessVersion = 2; },
    (candidate) => {
      const revised = structuredClone(candidate.facts.handover[0]);
      revised.ref.businessVersion = 2;
      revised.signatures = [];
      const evidence = revised.attachmentEvidenceRefs[0];
      evidence.fileVersionId = "80000000-0000-0000-0000-000000000303";
      evidence.fileId = "81000000-0000-0000-0000-000000000303";
      evidence.objectVersionId = "object.handover.alpha.2";
      evidence.owningBusinessVersion = structuredClone(revised.ref);
      candidate.facts.handover.push(revised);
      candidate.facts.fileVersions.push(structuredClone(evidence));
      candidate.facts.contracts[0].requiredHandoverRef = structuredClone(revised.ref);
      const command = candidate.transitions.find((item) => item.id === activationId).command;
      command.handoverRevision = structuredClone(revised.ref);
      command.command.evidenceRefs = [structuredClone(evidence)];
    }
  ]) assert.ok(errorsFor(change).some((error) => error.includes(`${activationId}: derived outcome is denied`)));
});

test("site field register only contains a derived eligible exact shop revision", () => {
  assert.ok(errorsFor((candidate) => {
    candidate.facts.fieldRegister[0].shopRevision = structuredClone(candidate.facts.shops[0].ref);
  }).some((error) => error.includes("fieldRegister")));
  assert.ok(errorsFor((candidate) => {
    candidate.facts.designRevisions[1].majorComments[0].state = "open";
  }).some((error) => error.includes("fieldRegister")));
});

test("contracts phase preserves contract-local handover and configured submission authority", () => {
  for (const id of ["CP-OTHER-CONTRACT-HANDOVER", "CP-MISSING-CONFIGURED-SUBMITTER", "CP-REVOKED-SUBMITTER"]) {
    assert.ok(errorsFor((candidate) => {
      candidate.transitions.find((item) => item.id === id).expected.outcome = "committed";
    }).some((error) => error.includes("derived outcome is denied")));
  }
  assert.ok(errorsFor((candidate) => {
    candidate.transitions.find((item) => item.id === "CP-WARNED-UNAPPROVED-SHOP-SUBMISSION").command.confirmedDesignWarning = false;
  }).some((error) => error.includes("derived outcome is denied")));
  assert.ok(errorsFor((candidate) => {
    const contract = candidate.facts.contracts[1];
    const handover = structuredClone(candidate.facts.handover[0]);
    handover.ref.recordId = "70000000-0000-0000-0000-000000000002";
    handover.contractRef = structuredClone(contract.ref);
    handover.scope = structuredClone(contract.scope);
    handover.designatedOwnerProjectManagerId = "90000000-0000-0000-0000-000000000016";
    for (const [index, actor, company] of [[0, "016", candidate.facts.projects[0].ownerCompanyId], [1, "018", contract.awardedCompanyId], [2, "017", candidate.facts.executionAppointments[1].companyId]]) {
      handover.signatures[index].actorId = `90000000-0000-0000-0000-${actor.padStart(12, "0")}`;
      handover.signatures[index].companyId = company;
    }
    const evidence = handover.attachmentEvidenceRefs[0];
    evidence.fileVersionId = "80000000-0000-0000-0000-000000000302";
    evidence.fileId = "81000000-0000-0000-0000-000000000302";
    evidence.objectVersionId = "object.handover.beta.1";
    evidence.scope = structuredClone(contract.scope);
    evidence.owningBusinessVersion = structuredClone(handover.ref);
    candidate.facts.fileVersions.push(structuredClone(evidence));
    candidate.facts.handover.push(handover);
    candidate.transitions.find((item) => item.id === "CP-OTHER-CONTRACT-HANDOVER").command.command.evidenceRefs = [structuredClone(evidence)];
  }).some((error) => error.includes("CP-OTHER-CONTRACT-HANDOVER: derived outcome is committed")));
});

test("contracts phase blocks a Major-dependent approval and self approval", () => {
  assert.ok(errorsFor((candidate) => {
    const shop = candidate.facts.shops[2];
    const command = candidate.transitions.find((item) => item.id === "CP-OPEN-MAJOR-DENIES-APPROVAL");
    command.command.shopRevision = structuredClone(shop.ref);
    command.command.designRevision = structuredClone(shop.designRevision);
    command.command.designRevisionId = shop.designRevisionId;
    command.command.command.evidenceRefs = [structuredClone(shop.sourceEvidence)];
    command.expected.outcome = "committed";
    candidate.facts.designRevisions[1].majorComments[0].state = "open";
  }).some((error) => error.includes("derived outcome is denied")));
  assert.ok(errorsFor((candidate) => {
    candidate.transitions.find((item) => item.id === "CP-SELF-APPROVAL-DENIED").expected.outcome = "committed";
  }).some((error) => error.includes("derived outcome is denied")));
  assert.ok(errorsFor((candidate) => {
    candidate.transitions.find((item) => item.id === "CP-APPROVED-SHOP-DECISION").command.decision = "Rejected";
  }).some((error) => error.includes("derived outcome is denied")));
});

test("contracts phase requires a reasoned Resident Engineer override for a date mismatch", () => {
  assert.ok(errorsFor((candidate) => {
    candidate.facts.programme.residentEngineerOverride.actorId = "90000000-0000-0000-0000-000000000099";
  }).some((error) => error.includes("derived outcome is denied")));
  assert.deepEqual(errorsFor((candidate) => {
    candidate.facts.programme.activities[0].plannedEnd = candidate.facts.contracts[0].completionDate;
    candidate.facts.programme.residentEngineerOverride.actorId = "90000000-0000-0000-0000-000000000099";
  }), []);
});

test("contracts phase treats exact retry as historical and conflicting retry as mutation-free", () => {
  assert.deepEqual(validateContractsPhase(), []);
  assert.ok(errorsFor((candidate) => {
    candidate.transitions.find((item) => item.id === "CP-IDENTICAL-RETRY").command.command.inputFingerprint = "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee";
  }).some((error) => error.includes("derived outcome is conflict")));
  const staleErrors = errorsFor((candidate) => { candidate.facts.contracts[2].versions.concurrencyVersion = 2; });
  assert.ok(staleErrors.some((error) => error.includes("CP-LOA-DRAFT: derived outcome is denied")));
  assert.ok(staleErrors.every((error) => !error.includes("CP-IDENTICAL-RETRY: derived outcome")));
});

test("contracts phase binds a committed v2 event to its producer, source scope, and command evidence", () => {
  for (const change of [
    (candidate) => { candidate.events[0].producer.name = "foreign-phase"; },
    (candidate) => { candidate.events[0].source.recordType = "tender"; },
    (candidate) => { candidate.events[0].scope.contractId = "50000000-0000-0000-0000-000000000099"; },
    (candidate) => { candidate.events[0].payload.transition = "shop.decide"; },
    (candidate) => { candidate.events[2].source.businessVersion = 2; },
    (candidate) => { candidate.events[2].attribution.organisationId = "30000000-0000-0000-0000-000000000001"; },
    (candidate) => { candidate.events[5].payload.result.recordId = "74000000-0000-0000-0000-000000000099"; },
    (candidate) => { candidate.events[0].payload.evidenceRefs.push(candidate.facts.contracts[0].signedTermsEvidenceRefs[0]); }
  ]) assert.notDeepEqual(errorsFor(change), []);
});

test("contracts phase fixture and transition schemas stay closed", () => {
  assert.ok(errorsFor((candidate) => { candidate.clientSuppliedActor = "not-authority"; }).some((error) => error.includes("must NOT have additional properties")));
  assert.ok(errorsFor((candidate) => { candidate.transitions[0].command.claimedRole = "OwnerCEO"; }).some((error) => error.includes("must NOT have additional properties")));
  assert.ok(errorsFor((candidate) => { delete candidate.transitions.find((item) => item.id === "CP-HANDOVER-UNLOCKS-WITH-PENDING-PROGRAMME").command.handoverRevision; }).some((error) => error.includes("must have required property 'handoverRevision'")));
  assert.ok(errorsFor((candidate) => { candidate.facts.handover.push(structuredClone(candidate.facts.handover[0])); }).some((error) => error.includes("duplicate exact revision")));
});

test("public API projection keeps storage pins internal and exposes application FileVersion identity", () => {
  const directory = mkdtempSync(join(tmpdir(), "contracts-phase-public-"));
  try {
    const output = join(directory, "bundle.json");
    const cli = fileURLToPath(new URL("../node_modules/@redocly/cli/bin/cli.js", import.meta.url));
    const source = fileURLToPath(new URL("../openapi/phases/contracts-phase.yaml", import.meta.url));
    const bundled = spawnSync(process.execPath, [cli, "bundle", source, "--dereferenced", "--output", output, "--ext", "json"], { encoding: "utf8" });
    assert.equal(bundled.status, 0, bundled.stderr);
    const publicApi = JSON.parse(readFileSync(output, "utf8"));
    const serialized = JSON.stringify({ paths: publicApi.paths, schemas: publicApi.components.schemas, examples: publicApi.components.examples });
    for (const forbidden of ["objectVersionId", "object_version_id", "bucket", "storage_key", "signed_url", "access_token", "checksum_sha256", "award_value_minor", "grant_id", "audience_grants"]) assert.ok(!serialized.includes(forbidden), `public API exposes ${forbidden}`);
    const field = publicApi.components.schemas.FieldDocumentListEnvelope;
    assert.ok(JSON.stringify(field).includes("file_version_id"));
    const fieldExample = publicApi.components.examples.PendingProgrammeFieldDocuments.value;
    const internalField = fixture().facts.fieldRegister[0];
    assert.equal(fieldExample.data.length, 1);
    assert.equal(fieldExample.data[0].file_version_id, internalField.fileVersionId);
    assert.equal(fieldExample.data[0].shop_revision.record_id, internalField.shopRevision.recordId);
    assert.equal(fieldExample.data[0].design_revision.record_id, internalField.designRevision.recordId);
    const activation = publicApi.components.examples.ActivateSiteCommand.value;
    const requiredHandover = fixture().facts.contracts[0].requiredHandoverRef;
    assert.equal(activation.handover_revision.record_id, requiredHandover.recordId);
    assert.equal(activation.handover_revision.business_version, requiredHandover.businessVersion);
    const ajv = new Ajv2020({ strict: false, allErrors: true });
    addFormats(ajv);
    const draftOperation = publicApi.paths["/api/v1/contracts/{contractId}/commands/create-draft"].post;
    const draftRequest = draftOperation.requestBody.content["application/json"].schema;
    const draftExample = publicApi.components.examples.CreateDraftCommand.value;
    const internalDraft = fixture().transitions.find((item) => item.id === "CP-LOA-DRAFT").command;
    assert.equal(draftOperation.operationId, "createContractDraftFromAcceptedLoa");
    assert.equal(draftExample.accepted_loa_revision.record_id, internalDraft.acceptedLoaRevision.recordId);
    assert.equal(draftExample.accepted_loa_revision.business_version, internalDraft.acceptedLoaRevision.businessVersion);
    assert.equal(draftExample.terms_file_version_id, internalDraft.termsFileVersionId);
    assert.equal(draftExample.terms_file_version_id, internalDraft.command.evidenceRefs[0].fileVersionId);
    const validateDraft = ajv.compile(draftRequest);
    assert.ok(validateDraft(draftExample), JSON.stringify(validateDraft.errors));
    for (const field of ["accepted_loa_revision", "terms_file_version_id"]) {
      const missing = structuredClone(draftExample);
      delete missing[field];
      assert.equal(validateDraft(missing), false, `${field} must be required`);
    }
    for (const [field, value] of [["actor_id", "90000000-0000-0000-0000-000000000001"], ["state", "Draft"], ["grant_id", "91000000-0000-0000-0000-000000000013"], ["object_version_id", "object.terms.gamma.1"]]) {
      assert.equal(validateDraft({ ...draftExample, [field]: value }), false, `${field} must be rejected`);
    }
    for (const pathItem of Object.values(publicApi.paths)) for (const operation of Object.values(pathItem)) {
      const bodies = [operation.requestBody?.content?.["application/json"], ...Object.values(operation.responses ?? {}).map((response) => response.content?.["application/json"])];
      for (const body of bodies) if (body?.examples) {
        const validate = ajv.compile(body.schema);
        for (const example of Object.values(body.examples)) assert.ok(validate(example.value), JSON.stringify(validate.errors));
      }
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

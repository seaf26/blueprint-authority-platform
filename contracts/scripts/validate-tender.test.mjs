import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import test from "node:test";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";

import { projectIssuedTenderDocuments, projectTenderStatus, publicationBlockers, validateTenderContracts, validateTenderEvaluationConfiguration } from "./validate-tender.mjs";

function fixture() {
  return JSON.parse(readFileSync(new URL("../fixtures/tender.fixture.json", import.meta.url), "utf8"));
}

function denial(id, mutate) {
  const data = fixture();
  mutate(data);
  const errors = validateTenderContracts({ overrideFixture: data });
  assert.ok(errors.some((error) => error.includes(id) && error.includes("derived outcome is denied")), `${id}: ${errors.join("; ")}`);
}

test("accepted tender fixture validates", () => {
  assert.deepEqual(validateTenderContracts(), []);
});

test("T-01 proposed publication fixture pins the declared section and exact documents without BOQ-line partitioning", () => {
  const data = fixture();
  const request = data.facts.proposedPublicationRequest;
  assert.deepEqual(request.scope, { kind: "sections", section_refs: [data.facts.package.sectionNumber] });
  assert.equal(request.boq_file_version_id, data.facts.package.documentVersions.boq.fileVersionId);
  assert.equal("boq_lines" in request, false);
  assert.equal("boq_line_ids" in request, false);
  assert.equal("boq_partitions" in request, false);

  const incorrectBoq = structuredClone(data);
  incorrectBoq.facts.proposedPublicationRequest.boq_file_version_id = "50000000-0000-0000-0000-000000000099";
  assert.ok(validateTenderContracts({ overrideFixture: incorrectBoq }).some((error) =>
    error.includes("proposed publication request does not align"),
  ));

  const linePartition = structuredClone(data);
  linePartition.facts.proposedPublicationRequest.boq_line_ids = ["BOQ-001"];
  assert.notDeepEqual(validateTenderContracts({ overrideFixture: linePartition }), []);
});

test("pre-qualification fixture binds Pass/Fail decisions to the package requirements version without scoring", () => {
  const data = fixture();
  const requirementsVersionId = data.facts.prequalification.requirementsVersionId;
  assert.match(requirementsVersionId, /^[0-9a-f-]{36}$/i);
  for (const attempt of data.facts.prequalification.attempts) {
    assert.equal(attempt.requirementsVersionId, requirementsVersionId);
  }
  for (const decision of data.facts.qualifications) {
    assert.equal(decision.requirementsVersionId, requirementsVersionId);
    assert.equal("criteriaRef" in decision, false);
    assert.equal("score" in decision, false);
  }
  const command = data.transitions.find(({ command }) => command.commandType === "tender.prequalification.evaluate")?.command;
  assert.equal(command?.qualificationDecision?.requirementsVersionId, requirementsVersionId);
  assert.equal("criteriaRef" in (command?.qualificationDecision ?? {}), false);
  assert.equal("score" in (command?.qualificationDecision ?? {}), false);

  const staleShape = structuredClone(data);
  staleShape.facts.qualifications[0].score = 85;
  assert.notDeepEqual(validateTenderContracts({ overrideFixture: staleShape }), []);

  const staleRequirements = structuredClone(data);
  staleRequirements.facts.qualifications[0].requirementsVersionId = "42000000-0000-0000-0000-000000000099";
  assert.ok(validateTenderContracts({ overrideFixture: staleRequirements }).some((error) =>
    error.includes("TN-PREQUAL-PASS-ALLOWED") && error.includes("derived outcome is denied"),
  ));
});

test("prequalification honors the six baseline evidence kinds and conditional bid bond", () => {
  const data = fixture();
  const { facts } = data;
  facts.prequalification.requiredEvidenceKinds = facts.prequalification.requiredEvidenceKinds.filter((kind) => kind !== "bidBond");
  delete facts.prequalification.requiredEvidenceExpiry.bidBond;
  const bondFileVersionIds = new Set();
  for (const attempt of facts.prequalification.attempts) {
    for (const ref of attempt.evidenceRefs) {
      if (ref.objectVersionId.includes("bidBond")) bondFileVersionIds.add(ref.fileVersionId);
    }
    attempt.evidenceRefs = attempt.evidenceRefs.filter((ref) => !bondFileVersionIds.has(ref.fileVersionId));
  }
  for (const decision of facts.qualifications) {
    decision.evidence = decision.evidence.filter((entry) => entry.kind !== "bidBond");
  }
  for (const transition of data.transitions) {
    transition.command.evidenceRefs = (transition.command.evidenceRefs ?? []).filter((ref) => !ref.objectVersionId.includes("bidBond"));
  }

  const ownerStatus = projectTenderStatus({ facts, actorId: "10000000-0000-0000-0000-000000000001" });
  assert.equal(ownerStatus.counts.qualified, 2);

  facts.qualifications[0].requirementsVersionId = "42000000-0000-0000-0000-000000000099";
  const staleOwnerStatus = projectTenderStatus({ facts, actorId: "10000000-0000-0000-0000-000000000001" });
  assert.equal(staleOwnerStatus.counts.qualified, 1);

  facts.qualifications[0].requirementsVersionId = facts.prequalification.requirementsVersionId;
});

test("Tender fixture schema allows the optional bond and category-specific missing expiry", () => {
  const data = fixture();
  data.facts.prequalification.requiredEvidenceKinds = data.facts.prequalification.requiredEvidenceKinds.filter((kind) => kind !== "bidBond");
  delete data.facts.prequalification.requiredEvidenceExpiry.bidBond;
  data.facts.qualifications = data.facts.qualifications.map((decision) => ({
    ...decision,
    evidence: decision.evidence.filter((entry) => entry.kind !== "bidBond").map(({ expiresAt, ...entry }) => entry),
  }));
  for (const attempt of data.facts.prequalification.attempts) {
    attempt.evidenceRefs = attempt.evidenceRefs.filter((ref) => !ref.objectVersionId.includes("bidBond"));
  }

  const directory = fileURLToPath(new URL("../schemas", import.meta.url));
  const ajv = new Ajv2020({ allErrors: true, strict: true }); addFormats(ajv);
  for (const name of readdirSync(directory).filter((item) => item.endsWith(".json")).sort()) {
    ajv.addSchema(JSON.parse(readFileSync(join(directory, name), "utf8")));
  }
  const validate = ajv.getSchema("https://blueprint-authority.local/contracts/tender-fixture/v1");
  assert.ok(validate, "Tender fixture schema is registered");
  assert.equal(validate(data), true, JSON.stringify(validate.errors));
});

test("Tender setup read operations are protected and return exact administrative projections", () => {
  const directory = mkdtempSync(join(tmpdir(), "tender-setup-read-contract-"));
  try {
    const output = join(directory, "tender.json");
    const cli = fileURLToPath(new URL("../node_modules/@redocly/cli/bin/cli.js", import.meta.url));
    const spec = fileURLToPath(new URL("../openapi/phases/tender.yaml", import.meta.url));
    const bundle = spawnSync(process.execPath, [cli, "bundle", spec, "--ext", "json", "--output", output], { encoding: "utf8" });
    assert.equal(bundle.status, 0, bundle.stderr || bundle.stdout);
    const api = JSON.parse(readFileSync(output, "utf8"));
    const catalog = api.paths["/api/v1/tender-setup/work-fields"]?.get;
    const history = api.paths["/api/v1/projects/{projectId}/tender-work-fields/{workFieldId}/criteria-versions"]?.get;
    assert.equal(catalog?.operationId, "listTenderSetupWorkFields");
    assert.equal(history?.operationId, "listTenderQualificationCriteriaVersions");
    assert.deepEqual(catalog.security, [{ BearerAuth: [] }]);
    assert.deepEqual(history.security, [{ BearerAuth: [] }]);
    assert.equal(catalog.responses["403"].content["application/json"].schema.$ref, "#/components/schemas/TenderSetupErrorEnvelope");
    assert.equal(history.responses["403"].content["application/json"].schema.$ref, "#/components/schemas/TenderSetupErrorEnvelope");
    assert.equal(catalog.responses["200"].content["application/json"].schema.$ref, "#/components/schemas/TenderSetupWorkFieldsEnvelope");
    assert.equal(history.responses["200"].content["application/json"].schema.$ref, "#/components/schemas/TenderCriteriaVersionListEnvelope");
    assert.equal(api.components.schemas.TenderSetupWorkFieldsEnvelope.additionalProperties, false);
    assert.equal(api.components.schemas.TenderCriteriaVersionListEnvelope.additionalProperties, false);

    const aggregateOutput = join(directory, "aggregate.json");
    const aggregateSpec = fileURLToPath(new URL("../openapi/v1.yaml", import.meta.url));
    const aggregateBundle = spawnSync(process.execPath, [cli, "bundle", aggregateSpec, "--ext", "json", "--output", aggregateOutput], { encoding: "utf8" });
    assert.equal(aggregateBundle.status, 0, aggregateBundle.stderr || aggregateBundle.stdout);
    const aggregate = JSON.parse(readFileSync(aggregateOutput, "utf8"));
    assert.equal(aggregate.paths["/api/v1/tender-setup/work-fields"]?.get?.operationId, "listTenderSetupWorkFields");
  } finally { rmSync(directory, { recursive: true, force: true }); }
});

test("aggregate OpenAPI exposes each Tender review operation declared by the phase", () => {
  const directory = mkdtempSync(join(tmpdir(), "tender-review-aggregate-"));
  try {
    const cli = fileURLToPath(new URL("../node_modules/@redocly/cli/bin/cli.js", import.meta.url));
    const phaseOutput = join(directory, "tender-phase.json");
    const aggregateOutput = join(directory, "aggregate.json");
    const phase = fileURLToPath(new URL("../openapi/phases/tender.yaml", import.meta.url));
    const aggregate = fileURLToPath(new URL("../openapi/v1.yaml", import.meta.url));
    assert.equal(spawnSync(process.execPath, [cli, "bundle", phase, "--ext", "json", "--output", phaseOutput], { encoding: "utf8" }).status, 0);
    assert.equal(spawnSync(process.execPath, [cli, "bundle", aggregate, "--ext", "json", "--output", aggregateOutput], { encoding: "utf8" }).status, 0);
    const phasePaths = JSON.parse(readFileSync(phaseOutput, "utf8")).paths;
    const aggregatePaths = JSON.parse(readFileSync(aggregateOutput, "utf8")).paths;
    for (const [path, operationId] of [
      ["/api/v1/tenders/{tenderId}/evaluation-configurations/commands:amend", "amendTenderEvaluationCriteria"],
      ["/api/v1/tenders/{tenderId}/commands:extend-deadline", "extendTenderBidDeadline"]
    ]) {
      assert.equal(phasePaths[path]?.post?.operationId, operationId);
      assert.equal(aggregatePaths[path]?.post?.operationId, operationId);
    }
  } finally { rmSync(directory, { recursive: true, force: true }); }
});

test("phase and aggregate OpenAPI expose the synchronized Tender inventory operations without commercial fields", () => {
  const directory = mkdtempSync(join(tmpdir(), "tender-route-inventory-contract-"));
  try {
    const cli = fileURLToPath(new URL("../node_modules/@redocly/cli/bin/cli.js", import.meta.url));
    const phaseOutput = join(directory, "tender-phase.json");
    const aggregateOutput = join(directory, "aggregate.json");
    const phase = fileURLToPath(new URL("../openapi/phases/tender.yaml", import.meta.url));
    const aggregate = fileURLToPath(new URL("../openapi/v1.yaml", import.meta.url));
    assert.equal(spawnSync(process.execPath, [cli, "bundle", phase, "--ext", "json", "--output", phaseOutput], { encoding: "utf8" }).status, 0);
    assert.equal(spawnSync(process.execPath, [cli, "bundle", aggregate, "--ext", "json", "--output", aggregateOutput], { encoding: "utf8" }).status, 0);
    const phasePaths = JSON.parse(readFileSync(phaseOutput, "utf8")).paths;
    const aggregatePaths = JSON.parse(readFileSync(aggregateOutput, "utf8")).paths;
    const routes = [
      ["GET", "/api/v1/tenders/my-technical-review-tenders", "listMyTenderTechnicalReviews"],
      ["GET", "/api/v1/tenders/opportunities", "listTenderOpportunities"],
    ];
    for (const path of [
      "/api/v1/tenders/{tenderId}/technical-recommendations",
      "/api/v1/tenders/{tenderId}/technical-recommendations/{recommendationId}/decision",
    ]) {
      assert.equal(phasePaths[path], undefined, `${path} is deferred from the Tender phase`);
      assert.equal(aggregatePaths[path], undefined, `${path} is deferred from the aggregate API`);
    }
    for (const [method, path, operationId] of routes) {
      const key = method.toLowerCase();
      const operation = phasePaths[path]?.[key];
      assert.equal(operation?.operationId, operationId, `${method} ${path} phase operation`);
      assert.deepEqual(operation?.security, [{ BearerAuth: [] }]);
      assert.equal(aggregatePaths[path]?.[key]?.operationId, operationId, `${method} ${path} aggregate operation`);
      assert.doesNotMatch(JSON.stringify(operation), /price|financial.envelope|award|letter.of.award/i);
    }
  } finally { rmSync(directory, { recursive: true, force: true }); }
});

test("unverified clarification email reply ingress is absent from phase and aggregate OpenAPI", () => {
  const directory = mkdtempSync(join(tmpdir(), "tender-email-ingress-security-"));
  try {
    const cli = fileURLToPath(new URL("../node_modules/@redocly/cli/bin/cli.js", import.meta.url));
    const phaseOutput = join(directory, "tender-phase.json");
    const aggregateOutput = join(directory, "aggregate.json");
    const phase = fileURLToPath(new URL("../openapi/phases/tender.yaml", import.meta.url));
    const aggregate = fileURLToPath(new URL("../openapi/v1.yaml", import.meta.url));
    assert.equal(spawnSync(process.execPath, [cli, "bundle", phase, "--ext", "json", "--output", phaseOutput], { encoding: "utf8" }).status, 0);
    assert.equal(spawnSync(process.execPath, [cli, "bundle", aggregate, "--ext", "json", "--output", aggregateOutput], { encoding: "utf8" }).status, 0);
    const hasOperation = (path, file) => Boolean(JSON.parse(readFileSync(file, "utf8")).paths[path]?.post);
    for (const file of [phaseOutput, aggregateOutput]) {
      assert.equal(hasOperation("/api/v1/tender-clarification-email-replies", file), false);
    }
  } finally { rmSync(directory, { recursive: true, force: true }); }
});

test("public Tender contract excludes sealed BOQ prices, financial scoring, deferred review operations, and inbound email ingress", () => {
  const directory = mkdtempSync(join(tmpdir(), "tender-deferred-contract-surface-"));
  try {
    const cli = fileURLToPath(new URL("../node_modules/@redocly/cli/bin/cli.js", import.meta.url));
    const phaseOutput = join(directory, "tender-phase.json");
    const phase = fileURLToPath(new URL("../openapi/phases/tender.yaml", import.meta.url));
    assert.equal(spawnSync(process.execPath, [cli, "bundle", phase, "--ext", "json", "--output", phaseOutput], { encoding: "utf8" }).status, 0);
    const api = JSON.parse(readFileSync(phaseOutput, "utf8"));
    const serialized = JSON.stringify(api);
    assert.equal(serialized.includes("base_line_prices"), false);
    assert.equal(serialized.includes("unit_price_minor"), false);
    assert.equal(serialized.includes("financial_scores"), false);
    assert.equal(serialized.includes("recordTenderBidEvaluation"), false);
    assert.equal(serialized.includes("ingestTenderClarificationEmailReply"), false);
    assert.equal(serialized.includes("recommendTenderAward"), false);
    assert.equal(serialized.includes("approveTenderAward"), false);
    assert.equal(serialized.includes("acceptTenderLetterOfAward"), false);
    const command = api.components.schemas.SealedBidCommand;
    assert.ok(command.properties.financial_envelope_id, "financial envelope selection remains public");
    assert.equal(command.properties.base_line_prices, undefined);
    assert.equal(api.components.schemas.TenderBidLinePrice, undefined);
    assert.deepEqual(api.components.schemas.TenderEvaluationCriterion.properties.category, { const: "technical" });
  } finally { rmSync(directory, { recursive: true, force: true }); }
});

test("package dates, technical criteria, and completed registration bind authoritative source facts", () => {
  for (const [mutate, expected] of [
    [(data) => { data.facts.package.openingScheduledAt = "2026-10-23T10:16:00+03:00"; }, "package and opening schedule sources disagree"],
    [(data) => { data.facts.package.prequalificationDeadline = "2026-10-23T09:01:00+03:00"; }, "package and prequalification deadline sources disagree"],
    [(data) => { data.facts.technicalReport.criteriaVersion = 2; }, "TN-TECH-ALLOWED"],
    [(data) => { data.facts.registrations[0].resultId = "60000000-0000-0000-0000-000000000099"; }, "completed registration result/event does not bind"],
    [(data) => { data.completedCommands[0].result.eventId = data.events[0].eventId; }, "completed registration result/event does not bind"]
  ]) {
    const data = fixture(); mutate(data);
    assert.ok(validateTenderContracts({ overrideFixture: data }).some((error) => error.includes(expected)), expected);
  }
});

test("publication derives denial for four, duplicate, mismatched, or stale freezes", () => {
  for (const mutate of [
    (data) => { data.facts.designFreezes.pop(); },
    (data) => { data.facts.designFreezes[4].discipline = "Architectural"; },
    (data) => { data.facts.designFreezes[4].scope.projectId = "20000000-0000-0000-0000-000000000099"; },
    (data) => { data.facts.designFreezes[4].current = false; }
  ]) {
    const data = fixture();
    mutate(data);
    assert.ok(validateTenderContracts({ overrideFixture: data }).some((error) => error.includes("TN-PUBLISH-ALLOWED") && error.includes("derived outcome is denied")));
  }
});

test("current grant, package company, and acknowledgement facts govern sealed bid", () => {
  for (const mutate of [
    (data) => { data.facts.grants.find((grant) => grant.id === "grant-bidder").status = "revoked"; },
    (data) => { data.facts.grants.find((grant) => grant.id === "grant-bidder").companyId = "30000000-0000-0000-0000-000000000099"; },
    (data) => { data.facts.acknowledgements[0].acknowledged = false; }
  ]) {
    const data = fixture();
    mutate(data);
    assert.ok(validateTenderContracts({ overrideFixture: data }).some((error) => error.includes("TN-BID-ALLOWED") && error.includes("derived outcome is denied")));
  }
});

test("deadline is strictly before and receipt/event payloads do not disclose price", () => {
  const data = fixture();
  data.transitions.find((item) => item.id === "TN-BID-ALLOWED").serverTime = "2026-10-23T10:00:00+03:00";
  assert.ok(validateTenderContracts({ overrideFixture: data }).some((error) => error.includes("TN-BID-ALLOWED") && error.includes("derived outcome is denied")));
  const privacy = fixture();
  privacy.events[0].payload.price = 1;
  assert.ok(validateTenderContracts({ overrideFixture: privacy }).some((error) => error.includes("event schema") || error.includes("financial")));
});

test("opening and recommendation fail closed for missing configuration, attendees, minutes, or committee decision", () => {
  for (const [id, mutate] of [
    ["TN-OPEN-ALLOWED", (data) => { data.facts.opening.configurationPresent = false; }],
    ["TN-OPEN-ALLOWED", (data) => { data.facts.opening.actualAttendeeActorIds = ["10000000-0000-0000-0000-000000000010"]; }],
    ["TN-RECOMMEND-ALLOWED", (data) => { data.facts.minutes.signatures.pop(); }],
    ["TN-RECOMMEND-ALLOWED", (data) => { data.facts.comparison.committeeDecisionRef.recordType = "other.record"; }]
  ]) {
    const data = fixture();
    mutate(data);
    assert.ok(validateTenderContracts({ overrideFixture: data }).some((error) => error.includes(id) && error.includes("derived outcome is denied")));
  }
});

test("CEO self-approval, stale LOA, duplicate retry, and conflicting retry have deterministic outcomes", () => {
  const selfApproval = fixture();
  selfApproval.transitions.find((item) => item.id === "TN-AWARD-SELF-APPROVAL-DENIED").expected.outcome = "committed";
  assert.ok(validateTenderContracts({ overrideFixture: selfApproval }).some((error) => error.includes("TN-AWARD-SELF-APPROVAL-DENIED") && error.includes("derived outcome is denied")));
  const stale = fixture();
  stale.transitions.find((item) => item.id === "TN-LOA-ACCEPT-ALLOWED").command.target.businessVersion = 3;
  assert.ok(validateTenderContracts({ overrideFixture: stale }).some((error) => error.includes("TN-LOA-ACCEPT-ALLOWED") && error.includes("derived outcome is denied")));
  const duplicate = fixture();
  duplicate.transitions.find((item) => item.id === "TN-IDEMPOTENT-RETRY").expected.outcome = "conflict";
  assert.ok(validateTenderContracts({ overrideFixture: duplicate }).some((error) => error.includes("TN-IDEMPOTENT-RETRY") && error.includes("derived outcome is historical-result")));
  const conflict = fixture();
  conflict.transitions.find((item) => item.id === "TN-IDEMPOTENCY-CONFLICT").expected.outcome = "historical-result";
  assert.ok(validateTenderContracts({ overrideFixture: conflict }).some((error) => error.includes("TN-IDEMPOTENCY-CONFLICT") && error.includes("derived outcome is conflict")));
});

test("derived events reject wrong producer, source type, transition, scope, and evidence", () => {
  for (const mutate of [
    (data) => { data.events[0].producer.name = "other"; },
    (data) => { data.events[0].source.recordType = "other.record"; },
    (data) => { data.events[0].payload.transition = "other.transition"; },
    (data) => { data.events[0].scope.tenderId = "40000000-0000-0000-0000-000000000099"; },
    (data) => { data.events[0].payload.evidenceRefs[0].fileId = "50000000-0000-0000-0000-000000000099"; }
  ]) {
    const data = fixture();
    mutate(data);
    assert.notDeepEqual(validateTenderContracts({ overrideFixture: data }), []);
  }
});

test("BA-D14/T01/T02: publication pins all six original Design drawing revisions across five frozen packages", () => {
  const missing = fixture(); delete missing.facts.package.documentVersions.boq;
  assert.ok(validateTenderContracts({ overrideFixture: missing }).some((e) => e.includes("must have required property 'boq'")));
  for (const mutate of [
    (d) => { d.facts.package.documentVersions.boq = d.facts.package.documentVersions.conditions; },
    (d) => { d.facts.package.documentVersions.drawings[0].owningBusinessVersion.recordType = "tender.package"; },
    (d) => { d.facts.package.documentVersions.drawings[0].scope.tenderId = d.facts.package.id; },
    (d) => { d.facts.package.designVersionRefs[0].businessVersion++; },
    (d) => { d.facts.designFreezes[0].ref.recordId = d.facts.designFreezes[1].ref.recordId; }
  ]) denial("TN-PUBLISH-ALLOWED", mutate);
});

test("Design producer membership requires every current registered revision and original full pin", () => {
  const data = fixture();
  const { designSource, package: tenderPackage } = data.facts;
  assert.equal(designSource.disciplinePackages.length, 5);
  assert.equal(designSource.drawingRegister.length, 6);
  assert.equal(designSource.disciplinePackages[0].includedRevisions.length, 2);
  assert.deepEqual(tenderPackage.documentVersions.drawings.map((item) => item.fileVersionId), [
    "13000000-0000-4000-8000-000000000201", "13000000-0000-4000-8000-000000000009",
    "13000000-0000-4000-8000-000000000102", "13000000-0000-4000-8000-000000000103",
    "13000000-0000-4000-8000-000000000104", "13000000-0000-4000-8000-000000000105"
  ]);
  assert.ok(tenderPackage.documentVersions.drawings.every((item) => item.owningBusinessVersion.recordType === "design.drawing-revision" && item.scope.companyId === "30000000-0000-4000-8000-000000000001"));
  assert.deepEqual(validateTenderContracts(), []);
  for (const mutate of [
    (d) => { d.facts.package.documentVersions.drawings.splice(1, 1); },
    (d) => { d.facts.designSource.disciplinePackages[0].includedRevisions.splice(1, 1); },
    (d) => { d.facts.designSource.drawingRegister.pop(); },
    (d) => { d.facts.package.documentVersions.drawings[0].owningBusinessVersion.recordId = d.facts.designSource.disciplinePackages[0].ref.recordId; },
    (d) => { d.facts.package.documentVersions.drawings[0].scope.companyId = d.facts.package.ownerCompanyId; },
    (d) => { d.facts.package.documentVersions.drawings[0].checksumSha256 = "f".repeat(64); },
    (d) => { d.facts.designSource.disciplinePackages[0].includedRevisions[0].revisionId = "12000000-0000-4000-8000-000000000099"; },
    (d) => { d.facts.designSource.disciplinePackages[0].includedRevisions[1] = structuredClone(d.facts.designSource.disciplinePackages[0].includedRevisions[0]); },
    (d) => { d.facts.designSource.disciplinePackages[0].includedRevisions[1] = structuredClone(d.facts.designSource.disciplinePackages[1].includedRevisions[0]); },
    (d) => { d.facts.designSource.disciplinePackages[0].ref.businessVersion++; },
    (d) => { d.transitions.find((item) => item.id === "TN-PUBLISH-ALLOWED").command.sourceRefs.pop(); }
  ]) denial("TN-PUBLISH-ALLOWED", mutate);
  const missingMember = fixture(); missingMember.facts.designSource.disciplinePackages[0].includedRevisions.splice(1, 1);
  assert.ok(publicationBlockers(missingMember.facts).some((item) => item.discipline === "Architectural" && item.reason === "revision-membership-mismatch"));
  assert.equal(projectIssuedTenderDocuments({ facts: missingMember.facts, actorId: "10000000-0000-0000-0000-000000000002" }), null);
  const missingPin = fixture(); missingPin.facts.package.documentVersions.drawings.splice(1, 1);
  assert.ok(publicationBlockers(missingPin.facts).some((item) => item.discipline === "Architectural" && item.reason === "drawing-pin-mismatch"));
});

test("BA-D14 AC3: publication blockers name each missing or blocked discipline and drawing condition", () => {
  const data = fixture();
  data.facts.designFreezes.pop();
  data.facts.designFreezes.find((item) => item.discipline === "Structural").drawingCondition = "blocked";
  assert.deepEqual(publicationBlockers(data.facts), [
    { discipline: "Structural", reason: "drawing-condition-blocked" },
    { discipline: "Civil", reason: "missing-freeze" }
  ]);
  assert.ok(validateTenderContracts({ overrideFixture: data }).some((e) => e.includes("TN-PUBLISH-ALLOWED") && e.includes("denied")));
});

test("BA-T03/T05/T06: current Pass and exact company/package evidence govern issued documents", () => {
  assert.deepEqual(validateTenderContracts(), []);
  for (const mutate of [
    (d) => { d.facts.qualifications[0].packageId = "40000000-0000-0000-0000-000000000099"; },
    (d) => { d.facts.qualifications[0].evidence[0].expiresAt = "2026-10-22T00:00:00+03:00"; },
    (d) => { d.facts.qualifications[0].evidence[0].ref.fileVersionId = "50000000-0000-0000-0000-000000000099"; },
    (d) => { d.facts.registrations[0].companyId = "30000000-0000-0000-0000-000000000099"; }
  ]) denial("TN-DOCUMENTS-ALLOWED", mutate);
  const wrongFiles = fixture();
  wrongFiles.transitions.find((t) => t.id === "TN-DOCUMENTS-ALLOWED").expected.documentFileVersionIds[0] = "50000000-0000-0000-0000-000000000099";
  assert.ok(validateTenderContracts({ overrideFixture: wrongFiles }).some((e) => e.includes("exact issued file versions")));
});

test("BA-T08/T09: every current required numbered addendum needs its own acknowledgement", () => {
  denial("TN-BID-ALLOWED", (d) => { d.facts.acknowledgements[0].addendumVersion++; });
  denial("TN-BID-ALLOWED", (d) => {
    const addendum = structuredClone(d.facts.addenda[0]);
    addendum.number = 2;
    addendum.ref.recordId = "42000000-0000-0000-0000-000000000041";
    addendum.supersedesNumber = 1;
    d.facts.addenda.push(addendum);
  });
});

test("BA-T09/T10: exact technical version, encrypted financial envelope, receipt and server deadline are bound", () => {
  for (const mutate of [
    (d) => { d.transitions.find((t) => t.id === "TN-BID-ALLOWED").command.evidenceRefs.pop(); },
    (d) => { d.transitions.find((t) => t.id === "TN-BID-ALLOWED").command.financialEnvelopeId = "52000000-0000-0000-0000-000000000099"; },
    (d) => { d.facts.qualifications[0].status = "Fail"; }
  ]) denial("TN-BID-ALLOWED", mutate);
  const receipt = fixture(); receipt.facts.bidReceipt.financialEnvelopeId = "52000000-0000-0000-0000-000000000099";
  assert.ok(validateTenderContracts({ overrideFixture: receipt }).some((e) => e.includes("TN-BID-ALLOWED") && e.includes("sealed receipt")));
  const untrusted = fixture(); untrusted.transitions[0].command.companyId = untrusted.facts.package.ownerCompanyId;
  assert.ok(validateTenderContracts({ overrideFixture: untrusted }).some((e) => e.includes("must NOT have additional properties")));
});

test("T-04: the sealed receipt binds the Tender-owned encrypted financial-envelope selector", () => {
  const data = fixture();
  assert.equal(data.facts.bidReceipt.financialEnvelopeId, "52000000-0000-0000-0000-000000000004");
  const tampered = fixture();
  tampered.facts.bidReceipt.financialEnvelopeId = "52000000-0000-0000-0000-000000000099";
  assert.ok(validateTenderContracts({ overrideFixture: tampered }).some((error) => error.includes("TN-BID-ALLOWED") && error.includes("sealed receipt")));
});

test("BA-T09/T10: late and unqualified denials carry source-derived reasons and separate attempted audits", () => {
  const data = fixture();
  assert.equal(data.facts.deniedAttempts.length, 2);
  assert.deepEqual(validateTenderContracts({ overrideFixture: data }), []);
  const wrongReason = fixture(); wrongReason.transitions.find((t) => t.id === "TN-BID-LATE-DENIED").expected.reason = "NOT_QUALIFIED";
  assert.ok(validateTenderContracts({ overrideFixture: wrongReason }).some((e) => e.includes("denial reason does not match")));
  const forgedTime = fixture(); forgedTime.facts.deniedAttempts[0].attemptedAt = "2026-10-23T09:59:00+03:00";
  assert.ok(validateTenderContracts({ overrideFixture: forgedTime }).some((e) => e.includes("attempted audit does not bind")));
  const fakeEvent = fixture(); fakeEvent.transitions.find((t) => t.id === "TN-BID-LATE-DENIED").expected.eventIds = [fakeEvent.events[0].eventId];
  assert.ok(validateTenderContracts({ overrideFixture: fakeEvent }).some((e) => e.includes("denied/conflict command must not emit events")));
});

test("BA-T11/T12/DEC-03: authenticated exact appointments and same-version signatures bind opening", () => {
  for (const mutate of [
    (d) => { d.facts.opening.appointments[1].companyId = "30000000-0000-0000-0000-000000000099"; },
    (d) => { d.facts.authenticatedActorIds = d.facts.authenticatedActorIds.filter((id) => id !== d.facts.opening.actualAttendeeActorIds[1]); },
    (d) => { d.facts.opening.actualAttendeeActorIds[1] = d.facts.opening.actualAttendeeActorIds[0]; },
    (d) => { d.transitions.find((t) => t.id === "TN-OPEN-ALLOWED").serverTime = "2026-10-23T10:00:00+03:00"; }
  ]) denial("TN-OPEN-ALLOWED", mutate);
  const subset = fixture(); subset.facts.openingRecord.openedBidRefs = [];
  assert.ok(validateTenderContracts({ overrideFixture: subset }).some((e) => e.includes("openedBidRefs") || e.includes("TN-OPEN-ALLOWED")));
  denial("TN-RECOMMEND-ALLOWED", (d) => { d.facts.minutes.signatures[1].version++; });
  const pending = fixture(); pending.facts.minutes.signatures.pop();
  const errors = validateTenderContracts({ overrideFixture: pending });
  assert.ok(errors.some((e) => e.includes("TN-RECOMMEND-ALLOWED") && e.includes("denied")));
  assert.ok(!errors.some((e) => e.includes("TN-TECH-ALLOWED") && e.includes("denied")));
});

test("BA-T11/T13: two eligible sealed receipts open together and a failed technical bid stays out of ranking", () => {
  const data = fixture();
  assert.equal(data.facts.openingRecord.openedBidRefs.length, 2);
  assert.equal(data.facts.technicalReport.assessments.length, 2);
  assert.equal(data.facts.comparison.ranking.length, 1);
  assert.equal(data.facts.technicalReport.assessments[1].status, "Fail");
  denial("TN-OPEN-ALLOWED", (d) => { d.facts.openingRecord.openedBidRefs.pop(); });
  denial("TN-OPEN-ALLOWED", (d) => { d.facts.otherBidReceipts[0].companyId = "30000000-0000-0000-0000-000000000099"; });
  denial("TN-RECOMMEND-ALLOWED", (d) => { d.facts.technicalReport.assessments[1].status = "Pass"; });
  denial("TN-RECOMMEND-ALLOWED", (d) => { d.facts.recommendation.selectedBidRef = d.facts.otherBidReceipts[0].ref; });
});

test("BA-T13/T15/C03: supplied same-package Pass ranking, committee decision and self-approval rule", () => {
  for (const mutate of [
    (d) => { d.facts.comparison.ranking[0].packageRef.recordId = "40000000-0000-0000-0000-000000000099"; },
    (d) => { d.facts.comparison.ranking[0].technicalStatus = "Fail"; },
    (d) => { d.facts.comparison.committeeDecisionRef.recordType = "other.record"; }
  ]) denial("TN-RECOMMEND-ALLOWED", mutate);
  const combined = fixture();
  assert.ok(combined.facts.grants.some((g) => g.actorId === combined.facts.recommendation.preparedByActorId && g.action === "tender.award.approve" && g.roleReference === "Owner.CEO"));
  assert.deepEqual(validateTenderContracts({ overrideFixture: combined }), []);
});

test("BA-T16/SUB04: selected Director acceptance binds issued LOA and private Contracts handoff", () => {
  for (const mutate of [
    (d) => { d.facts.loa.companyId = "30000000-0000-0000-0000-000000000099"; },
    (d) => { d.facts.loa.state = "declined"; },
    (d) => { d.facts.loa.deadline = "2026-10-23T10:35:00+03:00"; },
    (d) => { d.facts.loa.addendumNumbers = []; },
    (d) => { d.facts.loaAcceptance.actorId = "10000000-0000-0000-0000-000000000099"; }
  ]) denial("TN-LOA-ACCEPT-ALLOWED", mutate);
  denial("TN-LOA-ACCEPT-ALLOWED", (d) => { d.facts.loa.concurrencyVersion = 2; });
});

test("deferred Tender award examples carry no price fields", () => {
  const schema = JSON.parse(readFileSync(new URL("../schemas/tender-fixture.schema.json", import.meta.url), "utf8"));
  const names = new Set(["disclosedAmount", "evaluatedAmount", "contractValue", "baseValueMinor", "base_value_minor", "price", "unitPrice"]);
  const visit = (value, found = []) => {
    if (Array.isArray(value)) for (const item of value) visit(item, found);
    else if (value && typeof value === "object") for (const [key, child] of Object.entries(value)) {
      if (names.has(key)) found.push(key);
      visit(child, found);
    }
    return found;
  };
  assert.deepEqual(visit(schema), []);
  assert.deepEqual(visit(fixture()), []);
  assert.ok(fixture().unresolvedDependencies.some((item) => item.includes("remain deferred")));
});

test("retry checks current authority, exact command facts, original result and new stale command", () => {
  denial("TN-IDEMPOTENT-RETRY", (d) => { d.facts.grants.find((g) => g.id === "grant-register").status = "revoked"; });
  const changed = fixture(); changed.transitions.find((t) => t.id === "TN-IDEMPOTENT-RETRY").command.expectedConcurrencyVersion++;
  assert.ok(validateTenderContracts({ overrideFixture: changed }).some((e) => e.includes("TN-IDEMPOTENT-RETRY") && e.includes("conflict")));
  const original = fixture(); original.transitions.find((t) => t.id === "TN-IDEMPOTENT-RETRY").expected.resultId = "60000000-0000-0000-0000-000000000099";
  assert.ok(validateTenderContracts({ overrideFixture: original }).some((e) => e.includes("exact stored result")));
  const advanced = fixture(); advanced.facts.package.businessVersion = 3;
  const advancedErrors = validateTenderContracts({ overrideFixture: advanced });
  assert.ok(advancedErrors.some((e) => e.includes("TN-BID-ALLOWED") && e.includes("denied")));
  assert.ok(!advancedErrors.some((e) => e.includes("TN-IDEMPOTENT-RETRY") && e.includes("derived outcome")));
  assert.deepEqual(validateTenderContracts(), []);
});

test("committed events bind source command, role, exact evidence and unique event identity", () => {
  for (const mutate of [
    (d) => { d.events[0].causationId = "61000000-0000-0000-0000-000000000099"; },
    (d) => { d.events[0].attribution.roleReference = "Owner.CEO"; },
    (d) => { d.events[0].payload.evidenceRefs[0].fileVersionId = "50000000-0000-0000-0000-000000000099"; },
    (d) => { d.events[1].eventId = d.events[0].eventId; }
  ]) {
    const data = fixture(); mutate(data);
    assert.notDeepEqual(validateTenderContracts({ overrideFixture: data }), []);
  }
});

test("BA-T04/T05: one further configured qualification attempt preserves the failed decision and original file ownership", () => {
  for (const mutate of [
    (d) => { d.facts.prequalification.maxAttempts = 1; },
    (d) => { d.facts.prequalification.resubmissionDeadline = "2026-10-23T08:30:00+03:00"; },
    (d) => { d.facts.prequalification.attempts[0].status = "Pass"; },
    (d) => { d.facts.prequalification.attempts[0].failureReason = ""; },
    (d) => { d.facts.prequalification.attempts[1].evidenceRefs[0].fileVersionId = "50000000-0000-0000-0000-000000000099"; },
    (d) => { d.facts.qualifications[0].requirementsVersionId = "42000000-0000-0000-0000-000000000099"; },
    (d) => { d.transitions.find((t) => t.id === "TN-PREQUAL-PASS-ALLOWED").command.qualificationDecision.requirementsVersionId = "42000000-0000-0000-0000-000000000099"; }
  ]) {
    const data = fixture(); mutate(data);
    const errors = validateTenderContracts({ overrideFixture: data });
    assert.ok(errors.some((e) => e.includes("TN-PREQUAL-SECOND-ALLOWED") || e.includes("TN-PREQUAL-PASS-ALLOWED") || e.includes("must NOT have")), errors.join("; "));
  }
});

test("BA-T07/T08: a third-company appointed Project Director keeps Out of Scope private and a scope change pending", () => {
  assert.deepEqual(validateTenderContracts(), []);
  for (const [id, mutate] of [
    ["TN-CLARIFICATION-1-ALLOWED", (d) => { delete d.facts.clarifications[0].response.reason; }],
    ["TN-CLARIFICATION-1-ALLOWED", (d) => { d.facts.clarifications[0].response.visibility = "published-addendum"; }],
    ["TN-CLARIFICATION-1-ALLOWED", (d) => { d.facts.clarificationAppointment.companyId = d.facts.package.ownerCompanyId; }],
    ["TN-CLARIFICATION-1-ALLOWED", (d) => { d.facts.clarificationAppointment.projectId = "20000000-0000-0000-0000-000000000099"; }],
    ["TN-CLARIFICATION-1-ALLOWED", (d) => { d.facts.clarifications[0].questionConcurrencyVersion = 2; }],
    ["TN-CLARIFICATION-2-ALLOWED", (d) => { d.facts.clarifications[1].response.visibility = "published-addendum"; }],
    ["TN-ADDENDUM-PUBLISH-ALLOWED", (d) => { d.facts.addenda[0].sourceClarificationRef.businessVersion++; }],
    ["TN-ADDENDUM-PUBLISH-ALLOWED", (d) => { d.facts.addenda[0].affectedEvidenceRefs[0].owningBusinessVersion.recordId = d.facts.package.id; }],
    ["TN-ADDENDUM-ACK-ALLOWED", (d) => { d.facts.acknowledgements[0].acknowledgedAt = "2026-10-23T08:59:00+03:00"; }]
  ]) denial(id, mutate);
});

test("a read-only public projection cannot contain storage pins or sealed financial data", () => {
  const data = fixture();
  const issued = projectIssuedTenderDocuments({ facts: data.facts, actorId: "10000000-0000-0000-0000-000000000002" });
  assert.equal(issued.documents.length, 11);
  assert.equal(issued.documents.filter((item) => item.kind === "drawings").length, 6);
  assert.ok(issued.documents.filter((item) => item.kind === "drawings").every((item) => item.source.revision_id && item.source.design_package_id));
  assert.equal(issued.addenda[0].changed_file_version_ids[0], data.facts.addenda[0].affectedEvidenceRefs[0].fileVersionId);
  assert.deepEqual(projectIssuedTenderDocuments({ facts: data.facts, actorId: "10000000-0000-0000-0000-000000000007" }), issued);
  assert.equal(projectIssuedTenderDocuments({ facts: data.facts, actorId: "10000000-0000-0000-0000-000000000009" }), null);
  const serialised = JSON.stringify(issued);
  for (const forbidden of ["objectVersionId", "checksumSha256", "owningBusinessVersion", "evaluatedAmount", "contractValue", "financialFileVersionId", "price", "amount", "bucket", "signedUrl", "token"]) assert.ok(!serialised.includes(forbidden));
});

test("BA-T17/C03: Owner counts and two contractor status views derive separately without private values", () => {
  const data = fixture();
  const owner = projectTenderStatus({ facts: data.facts, actorId: "10000000-0000-0000-0000-000000000001" });
  const bidderA = projectTenderStatus({ facts: data.facts, actorId: "10000000-0000-0000-0000-000000000002" });
  const bidderB = projectTenderStatus({ facts: data.facts, actorId: "10000000-0000-0000-0000-000000000007" });
  assert.equal(bidderA.stage, data.facts.package.state);
  assert.equal(bidderB.stage, data.facts.package.state);
  assert.deepEqual(owner.counts, { registered: 2, qualified: 2, disqualified: 0, bidSubmitted: 2, noBidQualified: 0 });
  assert.equal(bidderA.clarificationIds.length, 2);
  assert.deepEqual(bidderB.clarificationIds, [data.facts.clarifications[2].questionRef.recordId]);
  assert.deepEqual(owner.pendingItems, [{ kind: "clarification", recordId: data.facts.clarifications[2].questionRef.recordId, accountableParty: "Design.ProjectDirector", ageMinutes: 95 }]);
  const missingAck = fixture(); missingAck.facts.acknowledgements.find((item) => item.companyId === "30000000-0000-0000-0000-000000000004").acknowledged = false;
  assert.ok(projectTenderStatus({ facts: missingAck.facts, actorId: "10000000-0000-0000-0000-000000000001" }).pendingItems.some((item) => item.kind === "addendum" && item.accountableParty === "30000000-0000-0000-0000-000000000004" && item.ageMinutes === 105));
  assert.equal(bidderB.bidStatus, "submitted");
  assert.equal(projectTenderStatus({ facts: data.facts, actorId: "10000000-0000-0000-0000-000000000009" }), null);
  for (const view of [owner, bidderA, bidderB]) for (const forbidden of ["evaluatedAmount", "contractValue", "financialFileVersionId", "objectVersionId", "checksumSha256", "price", "amount"]) assert.ok(!JSON.stringify(view).includes(forbidden));
  data.facts.grants.find((g) => g.id === "grant-bidder-status").status = "revoked";
  assert.equal(projectTenderStatus({ facts: data.facts, actorId: "10000000-0000-0000-0000-000000000002" }), null);
  assert.equal(projectTenderStatus({ facts: data.facts, actorId: "10000000-0000-0000-0000-000000000007" }).bidStatus, "submitted");
  const noBid = fixture(); noBid.facts.otherBidReceipts = [];
  assert.equal(projectTenderStatus({ facts: noBid.facts, actorId: "10000000-0000-0000-0000-000000000001" }).counts.noBidQualified, 1);
  assert.equal(projectTenderStatus({ facts: noBid.facts, actorId: "10000000-0000-0000-0000-000000000007" }).bidStatus, "no-bid");
  const beforeDeadline = fixture(); beforeDeadline.facts.otherBidReceipts = [];
  beforeDeadline.facts.package.state = "published";
  beforeDeadline.facts.package.bidDeadline = new Date(Date.parse(beforeDeadline.facts.now) + 1).toISOString();
  assert.equal(projectTenderStatus({ facts: beforeDeadline.facts, actorId: "10000000-0000-0000-0000-000000000001" }).counts.noBidQualified, 0);
  assert.equal(projectTenderStatus({ facts: beforeDeadline.facts, actorId: "10000000-0000-0000-0000-000000000007" }).bidStatus, "not-submitted");
  const atDeadline = fixture(); atDeadline.facts.otherBidReceipts = [];
  atDeadline.facts.package.bidDeadline = atDeadline.facts.now;
  assert.equal(projectTenderStatus({ facts: atDeadline.facts, actorId: "10000000-0000-0000-0000-000000000001" }).counts.noBidQualified, 1);
  assert.equal(projectTenderStatus({ facts: atDeadline.facts, actorId: "10000000-0000-0000-0000-000000000007" }).bidStatus, "no-bid");
  const extendedDeadline = fixture(); extendedDeadline.facts.otherBidReceipts = [];
  extendedDeadline.facts.package.state = "published";
  extendedDeadline.facts.package.bidDeadlineVersion = 2;
  extendedDeadline.facts.package.bidDeadline = new Date(Date.parse(extendedDeadline.facts.now) + 60_000).toISOString();
  assert.equal(projectTenderStatus({ facts: extendedDeadline.facts, actorId: "10000000-0000-0000-0000-000000000001" }).counts.noBidQualified, 0);
  assert.equal(projectTenderStatus({ facts: extendedDeadline.facts, actorId: "10000000-0000-0000-0000-000000000007" }).bidStatus, "not-submitted");
  const expired = fixture(); expired.facts.qualifications[0].evidence[0].expiresAt = "2026-10-23T10:40:00+03:00";
  assert.equal(projectTenderStatus({ facts: expired.facts, actorId: "10000000-0000-0000-0000-000000000002" }).qualification, "not-current");
  assert.equal(projectTenderStatus({ facts: expired.facts, actorId: "10000000-0000-0000-0000-000000000001" }).counts.qualified, 1);
  const mislabeled = fixture(); mislabeled.transitions.find((t) => t.id === "TN-CONTRACTOR-STATUS-ALLOWED").expected.status.bidStatus = "no-bid";
  assert.ok(validateTenderContracts({ overrideFixture: mislabeled }).some((e) => e.includes("status projection is not derived")));
});

test("standalone OpenAPI examples and public projections validate; privileged fields are rejected", () => {
  const directory = mkdtempSync(join(tmpdir(), "pl01-tender-api-"));
  try {
    const output = join(directory, "tender.json");
    const cli = fileURLToPath(new URL("../node_modules/@redocly/cli/bin/cli.js", import.meta.url));
    const spec = fileURLToPath(new URL("../openapi/phases/tender.yaml", import.meta.url));
    const bundle = spawnSync(process.execPath, [cli, "bundle", spec, "--ext", "json", "--output", output], { encoding: "utf8" });
    assert.equal(bundle.status, 0, bundle.stderr || bundle.stdout);
    const api = JSON.parse(readFileSync(output, "utf8"));
    const ajv = new Ajv2020({ strict: false, allErrors: true }); addFormats(ajv);
    const validator = (name) => ajv.compile({ $schema: "https://json-schema.org/draft/2020-12/schema", components: { schemas: api.components.schemas }, $ref: `#/components/schemas/${name}` });
    assert.equal(validator("TenderReadEnvelope")(api.components.examples.TenderRead.value), true);
    assert.equal(validator("CommandResultEnvelope")(api.components.examples.CommandAccepted.value), true);
    assert.equal(validator("PublicationGuardErrorEnvelope")(api.components.examples.PublicationBlocked.value), true);
    assert.equal(validator("TenderPackagePublicationGuardFailedEnvelope")(api.components.examples.TenderPackagePublicationBlocked.value), true);
    assert.equal(api.paths["/api/v1/projects/{projectId}/tenders/commands/publish"].post.responses["201"].$ref, "#/components/responses/TenderPackagePublicationCommitted");
    const issued = projectIssuedTenderDocuments({ facts: fixture().facts, actorId: "10000000-0000-0000-0000-000000000002" });
    const validateIssued = validator("IssuedDocuments");
    assert.equal(validateIssued(issued), true, JSON.stringify(validateIssued.errors));
    assert.equal(validateIssued({ ...issued, object_version_id: "obj:private" }), false);
    const missingSource = structuredClone(issued); delete missingSource.documents[1].source;
    assert.equal(validateIssued(missingSource), false);
    const forgedSource = structuredClone(issued); forgedSource.documents[1].source.object_version_id = "obj:private";
    assert.equal(validateIssued(forgedSource), false);
    const validatePublish = validator("PublishTenderCommand");
    assert.equal(validatePublish({ expected_concurrency_version: 1, business_version: 2 }), true);
    assert.equal(validatePublish({ expected_concurrency_version: 1, business_version: 2, evidence_file_version_ids: [issued.documents[1].file_version_id] }), false);
    const validateStatus = validator("TenderStatus");
    assert.equal(validateStatus(projectTenderStatus({ facts: fixture().facts, actorId: "10000000-0000-0000-0000-000000000001" })), true);
    assert.equal(validateStatus(projectTenderStatus({ facts: fixture().facts, actorId: "10000000-0000-0000-0000-000000000002" })), true);
    const validateOpeningWorkspace = validator("TenderOpeningWorkspaceEnvelope");
    const openingWorkspace = {
      data: {
        tender_id: "40000000-0000-0000-0000-000000000001",
        project_id: "20000000-0000-4000-8000-000000000001",
        viewer_account_id: "30000000-0000-4000-8000-000000000002",
        viewer_role: "owner-procurement-manager",
        eligible_members: [
          { account_id: "30000000-0000-4000-8000-000000000003", label: "Chair", role_reference: "owner-tender-committee-chair" },
          { account_id: "30000000-0000-4000-8000-000000000004", label: "Member", role_reference: "owner-tender-committee-member" },
        ],
        configuration: null,
        attendance: { present_count: 0, required_count: null },
        readiness: { can_open: false, time_reached: false, quorum_met: false, blockers: ["committee-configuration-missing", "scheduled-time-not-reached", "financial-envelope-protection-unvalidated"] },
        financial_envelope_protection: "unvalidated",
      },
    };
    assert.equal(validateOpeningWorkspace(openingWorkspace), true, JSON.stringify(validateOpeningWorkspace.errors));
    assert.equal(validateOpeningWorkspace({ data: { ...openingWorkspace.data, financial_file_versions: ["private"] } }), false);
    const validateMyOpening = validator("MyTenderOpening");
    const myOpening = {
      tender_id: "40000000-0000-0000-0000-000000000001",
      project_id: "20000000-0000-0000-0000-000000000001",
      package_number: "TND-2026-001",
      opening_at: "2026-10-30T06:00:00Z",
      viewer_role: "owner-procurement-manager",
      can_read_status: false,
    };
    assert.equal(validateMyOpening(myOpening), true, JSON.stringify(validateMyOpening.errors));
    assert.equal(validateMyOpening({ ...myOpening, can_read_status: true }), true, "exact status-read capability is a boolean");
    assert.equal(validateMyOpening({ ...myOpening, can_read_status: "true" }), false, "status-read capability is not coerced");
    assert.equal(validateMyOpening({ ...myOpening, sealed_bid_prices: ["private"] }), false);
    const validateBid = validator("SealedBidCommand");
    const bid = { expected_concurrency_version: 1, business_version: 2, technical_file_version_id: fixture().facts.bidFiles.technical.fileVersionId, financial_envelope_id: fixture().facts.financialEnvelopes[0].id, package_version: 2 };
    assert.equal(validateBid(bid), true, JSON.stringify(validateBid.errors));
    assert.equal(validateBid({ ...bid, financial_file_version_id: bid.financial_envelope_id }), false);
    assert.equal(validateBid({ ...bid, base_line_prices: [] }), false, "closed price fields are rejected");
    for (const field of ["company_id", "server_time", "object_version_id", "price", "amount", "approval"]) assert.equal(validateBid({ ...bid, [field]: "forged" }), false, field);
  } finally { rmSync(directory, { recursive: true, force: true }); }
});

test("T-04: own sealed-bid reads document the current revision deadline version without financial disclosure", () => {
  const directory = mkdtempSync(join(tmpdir(), "t04-own-bid-read-"));
  try {
    const output = join(directory, "tender.json");
    const cli = fileURLToPath(new URL("../node_modules/@redocly/cli/bin/cli.js", import.meta.url));
    const spec = fileURLToPath(new URL("../openapi/phases/tender.yaml", import.meta.url));
    const bundle = spawnSync(process.execPath, [cli, "bundle", spec, "--ext", "json", "--output", output], { encoding: "utf8" });
    assert.equal(bundle.status, 0, bundle.stderr || bundle.stdout);
    const api = JSON.parse(readFileSync(output, "utf8"));
    const ajv = new Ajv2020({ strict: false, allErrors: true });
    addFormats(ajv);
    const validate = ajv.compile({
      $schema: "https://json-schema.org/draft/2020-12/schema",
      components: { schemas: api.components.schemas },
      $ref: "#/components/schemas/MySealedTenderBidEnvelope",
    });
    const response = {
      data: {
        tender_id: "40000000-0000-0000-0000-000000000001",
        package_business_version: 2,
        package_record_version: 3,
        draft_id: null,
        status: "submitted",
        technical_file_version_id: "41000000-0000-4000-8000-000000000001",
        financial_envelope_id: "42000000-0000-4000-8000-000000000001",
        draft_team_members: [],
        team_members: [{
          member_id: "43000000-0000-4000-8000-000000000001",
          bid_id: "44000000-0000-4000-8000-000000000001",
          bid_version: 2,
          name: "Synthetic Site Manager",
          role: "Site Manager",
          cv_file_version_id: "45000000-0000-4000-8000-000000000001",
          cv_version: 1,
        }],
        receipt: {
          record_type: "tender.bid",
          record_id: "44000000-0000-4000-8000-000000000001",
          business_version: 1,
          server_received_at: "2026-11-09T09:00:00.000Z",
        },
        revision: {
          current_bid_id: "44000000-0000-4000-8000-000000000001",
          current_bid_version: 2,
          expected_concurrency_version: 2,
          deadline_at: "2026-11-10T09:00:00.000Z",
          deadline_version: 3,
        },
      },
      meta: { correlation_id: "46000000-0000-4000-8000-000000000001", data_as_of: "2026-11-09T09:00:00.000Z" },
    };
    assert.equal(validate(response), true, JSON.stringify(validate.errors));
    assert.equal(validate({ ...response, data: { ...response.data, financial_amount: "private" } }), false);
    assert.equal(validate({ ...response, data: { ...response.data, revision: { ...response.data.revision, ciphertext: "private" } } }), false);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});


function mutateFixture(mutate) {
  const candidate = fixture();
  mutate(candidate);
  return candidate;
}

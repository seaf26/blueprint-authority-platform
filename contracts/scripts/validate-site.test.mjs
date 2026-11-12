import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";

import { validateSiteContracts } from "./validate-site.mjs";

function readFixture() {
  return JSON.parse(readFileSync(new URL("../fixtures/site.fixture.json", import.meta.url), "utf8"));
}

function errorsFor(change) {
  const fixture = readFixture();
  change(fixture);
  return validateSiteContracts({ overrideFixture: fixture });
}

test("site fixture derives approved A/B, correction C, one D NCR, and explicit NCR closure", () => {
  assert.deepEqual(validateSiteContracts(), []);
});

test("manual NCR evidence OpenAPI uses one unambiguous path with method-specific evidence IDs", () => {
  const openApi = readFileSync(new URL("../openapi/phases/site.yaml", import.meta.url), "utf8");
  const evidencePath = "/contracts/{contractId}/site/ncrs/{ncrId}/evidence/{kind}/{evidenceId}";
  const pathStart = openApi.indexOf(`  ${evidencePath}:`);
  assert.notEqual(pathStart, -1);
  const pathItem = openApi.slice(pathStart, openApi.indexOf("\n  /", pathStart + 1));
  assert.match(pathItem, /\n    get:/);
  assert.match(pathItem, /\n    post:/);
  assert.match(pathItem, /name: evidenceId[\s\S]*exact contract-scoped FileVersion ID/);
  assert.match(pathItem, /name: evidenceId[\s\S]*target NCR, Contractor response, or Consultant decision record/);
  assert.doesNotMatch(pathItem, /name: (?:fileVersionId|recordId)/);
  const aggregate = readFileSync(new URL("../openapi/v1.yaml", import.meta.url), "utf8");
  assert.match(aggregate, /\/contracts\/\{contractId\}\/site\/ncrs\/\{ncrId\}\/evidence\/\{kind\}\/\{evidenceId\}:/);
  assert.match(aggregate, /\$ref: '\.\/phases\/site\.yaml#\/paths\/~1contracts~1\{contractId\}~1site~1ncrs~1\{ncrId\}~1evidence~1\{kind\}~1\{evidenceId\}'/);
  assert.doesNotMatch(aggregate, /site\/ncrs\/\{ncrId\}\/evidence\/\{kind\}\/\{fileVersionId\}/);
});

test("Site team change documents the current-member conflict validation response", () => {
  const openApi = readFileSync(new URL("../openapi/phases/site.yaml", import.meta.url), "utf8");
  const path = "  /contracts/{contractId}/site/team-changes:";
  const pathStart = openApi.indexOf(path);
  assert.notEqual(pathStart, -1);
  const pathItem = openApi.slice(pathStart, openApi.indexOf("\n  /", pathStart + 1));
  const postStart = pathItem.indexOf("\n    post:");
  assert.notEqual(postStart, -1);
  const post = pathItem.slice(postStart);
  assert.match(post, /'422':[\s\S]*TEAM_MEMBER_ALREADY_CURRENT/);
});

test("Site team change documents the pending-replacement conflict response", () => {
  const openApi = readFileSync(new URL("../openapi/phases/site.yaml", import.meta.url), "utf8");
  const path = "  /contracts/{contractId}/site/team-changes:";
  const pathStart = openApi.indexOf(path);
  assert.notEqual(pathStart, -1);
  const pathItem = openApi.slice(pathStart, openApi.indexOf("\n  /", pathStart + 1));
  const postStart = pathItem.indexOf("\n    post:");
  assert.notEqual(postStart, -1);
  const post = pathItem.slice(postStart);
  assert.match(post, /'409':[\s\S]*TEAM_MEMBER_REPLACEMENT_PENDING/);
});

test("IR intake fails closed on missing handover party, wrong contract, ineligible drawing, or revoked grant", () => {
  for (const change of [
    (f) => { f.facts.handover.signers = f.facts.handover.signers.slice(0, 2); },
    (f) => { f.facts.handover.signers[1].handoverVersion = 2; },
    (f) => { f.facts.handover.contractRef.businessVersion = 5; },
    (f) => { f.facts.users[3].companyId = f.facts.contract.contractorCompanyId; },
    (f) => { f.facts.executionAppointment.status = "ended"; },
    (f) => { f.transitions.find((t) => t.id === "SITE-IR-SUBMIT").inputs.command.contractId = f.ids.otherContractId; },
    (f) => { f.facts.drawings[0].fieldEligible = false; },
    (f) => { f.facts.grants.find((g) => g.id === f.ids.siteEngineerGrantId).status = "revoked"; }
  ]) assert.ok(errorsFor(change).some((error) => error.includes("derived outcome is denied")));
  assert.ok(!errorsFor((f) => { f.facts.assignments = []; }).some((error) => error.includes("SITE-IR-SUBMIT: derived outcome is denied")));
});

test("grade decision requires a reason for B/C/D and warns when location presence is missing", () => {
  assert.ok(errorsFor((f) => { f.transitions.find((t) => t.id === "SITE-GRADE-B").inputs.command.reason = undefined; }).some((e) => e.includes("derived outcome is denied")));
  assert.ok(errorsFor((f) => { f.transitions.find((t) => t.id === "SITE-GRADE-A").expected.warnings = []; }).some((e) => e.includes("location warning")));
  assert.ok(errorsFor((f) => { f.transitions.find((t) => t.id === "SITE-GRADE-B").expected.result.warnings = []; }).some((e) => e.includes("visible warnings")));
  assert.ok(errorsFor((f) => { f.facts.gradeDecisions.find((d) => d.grade === "B").warnings = []; }).some((e) => e.includes("immutable grade decision")));
});

test("grade C preserves the original decision and creates no NCR", () => {
  assert.ok(errorsFor((f) => { f.transitions.find((t) => t.id === "SITE-GRADE-C").expected.eventIds.push(f.ids.ncrEventId); }).some((e) => e.includes("must not create an NCR")));
});

test("grade D retry is idempotent and cannot duplicate its linked NCR", () => {
  assert.ok(errorsFor((f) => { f.transitions.find((t) => t.id === "SITE-GRADE-D-RETRY").expected.eventIds.push(f.ids.ncrEventId); }).some((e) => e.includes("historical retry")));
});

test("stale versions and conflicting idempotency retry fail without private disclosure", () => {
  assert.ok(errorsFor((f) => { f.transitions.find((t) => t.id === "SITE-GRADE-A").inputs.command.expectedConcurrencyVersion = 999; }).some((e) => e.includes("derived outcome is denied")));
  assert.ok(errorsFor((f) => { f.transitions.find((t) => t.id === "SITE-GRADE-D-RETRY").inputs.command.inputFingerprint = "f".repeat(64); }).some((e) => e.includes("derived outcome is conflict")));
  assert.ok(errorsFor((f) => { f.transitions.find((t) => t.id === "SITE-GRADE-D-RETRY").inputs.command.reason = "Changed reason with old fingerprint"; }).some((e) => e.includes("derived outcome is conflict")));
  assert.ok(errorsFor((f) => { f.facts.grants.find((g) => g.id === "60000000-0000-0000-0000-000000000002").status = "revoked"; }).some((e) => e.includes("SITE-GRADE-D-RETRY: derived outcome is denied")));
});

test("unreleased predecessor prevents dependent assignment and grading without accepting dependent work", () => {
  for (const id of ["SITE-DEPENDENT-ASSIGN", "SITE-DEPENDENT-GRADE"]) {
    assert.ok(errorsFor((f) => { f.transitions.find((t) => t.id === id).expected.outcome = "committed"; }).some((e) => e.includes("derived outcome is denied")));
  }
});

test("available consultant Site Engineer can claim an open submitted IR; first active claim wins", () => {
  const target = "30000000-0000-0000-0000-000000000007";
  assert.ok(errorsFor((f) => { f.facts.records.find((r) => r.ref.recordId === target).predecessorIrId = undefined; }).some((e) => e.includes("derived outcome is committed")));
  assert.ok(errorsFor((f) => {
    f.facts.records.find((r) => r.ref.recordId === target).predecessorIrId = undefined;
    f.facts.assignments.push({ irId: target, inspectorId: "50000000-0000-0000-0000-000000000002", projectId: f.facts.project.id, discipline: "Structural", status: "active", contractId: f.facts.contract.ref.recordId, inspectorCompanyId: f.facts.executionAppointment.consultantCompanyId });
  }).length === 0);
  assert.ok(errorsFor((f) => {
    f.facts.records.find((r) => r.ref.recordId === target).predecessorIrId = undefined;
    f.transitions.find((t) => t.id === "SITE-DEPENDENT-ASSIGN").expected.outcome = "committed";
    f.facts.grants.find((g) => g.id === "60000000-0000-0000-0000-000000000006").roleId = "resident-engineer";
  }).some((error) => error.includes("SITE-DEPENDENT-ASSIGN: derived outcome is denied")));
});

test("NCR closure is explicit and never emits accepted quantity", () => {
  assert.ok(errorsFor((f) => { f.transitions.find((t) => t.id === "SITE-NCR-CLOSE").expected.acceptedQuantityRef = { recordType: "accepted-quantity", recordId: f.ids.acceptedQuantityId, businessVersion: 1 }; }).some((e) => e.includes("must not create payable quantity")));
});

test("derived v2 Site events reject incorrect producer, source, transition, scope, or exact evidence", () => {
  for (const change of [
    (f) => { f.events[0].producer.name = "other-contract"; },
    (f) => { f.events[0].source.recordType = "ncr"; },
    (f) => { f.events[0].payload.transition = "site.ir.grade-c"; },
    (f) => { f.events[0].scope.contractId = f.ids.otherContractId; },
    (f) => { f.events[0].payload.evidenceRefs[0].fileId = f.ids.otherFileId; }
  ]) assert.ok(errorsFor(change).some((e) => e.includes("event binding")));
});

test("current company appointment, phase, discipline and exact assignment bind each actor", () => {
  for (const change of [
    (f) => { f.facts.contract.active = false; },
    (f) => { f.facts.contract.projectId = f.ids.otherContractId; },
    (f) => { f.facts.executionAppointment.status = "ended"; },
    (f) => { f.facts.executionAppointment.consultantCompanyId = f.facts.contract.contractorCompanyId; },
    (f) => { f.facts.grants[1].companyId = f.facts.contract.contractorCompanyId; },
    (f) => { f.facts.users[1].companyId = f.facts.project.ownerCompanyId; },
    (f) => { f.facts.grants[1].restrictions.disciplines = ["Architectural"]; },
    (f) => { f.facts.grants[1].roleId = "contractor-site-engineer"; },
    (f) => { f.facts.grants[1].restrictions.phases = ["Design"]; },
    (f) => { f.facts.grants[1].restrictions.phases = ["ALL_PHASES"]; },
    (f) => { f.facts.grants[1].restrictions.disciplines = ["ALL_DISCIPLINES"]; },
    (f) => { f.facts.grants[1].restrictions.recordStates = ["ALL_RECORD_STATES"]; },
    (f) => { f.facts.grants[1].effectiveUntil = "2026-10-01T00:00:00+03:00"; },
    (f) => { f.facts.users[1].status = "inactive"; },
    (f) => { f.facts.assignments[1].status = "revoked"; },
    (f) => { f.facts.assignments[1].projectId = f.ids.otherContractId; },
    (f) => { f.facts.records[1].submittedByActorId = f.transitions.find((t) => t.id === "SITE-GRADE-A").inputs.actorId; }
  ]) assert.ok(errorsFor(change).some((e) => e.includes("derived outcome is denied")));
});

test("IR submission requires exact eligible drawing revision and evidence", () => {
  for (const change of [
    (f) => { f.facts.drawings[0].status = "blocked"; },
    (f) => { f.facts.drawings[0].discipline = "architectural"; },
    (f) => { f.facts.records[0].drawingRef.businessVersion = 3; },
    (f) => { f.transitions[0].inputs.command.workItemRef = "other-boq-item"; },
    (f) => { f.transitions[0].inputs.command.locationGrid = "other-grid"; },
    (f) => { f.transitions[0].inputs.command.evidenceRefs[0].fileVersionId = f.ids.otherFileId; },
    (f) => { f.facts.handover.signers[1].actorId = f.facts.handover.signers[0].actorId; }
  ]) assert.ok(errorsFor(change).some((e) => e.includes("derived outcome is denied")));
});

test("completed handover unlocks Site while the programme baseline remains pending", () => {
  const fixture = readFixture();
  assert.equal(fixture.facts.contract.programmeBaselineStatus, "pending");
  assert.deepEqual(validateSiteContracts(), []);
  assert.deepEqual(errorsFor((f) => { f.facts.contract.programmeBaselineStatus = "approved"; }), []);
});

test("committed submission requires its own event and event causation", () => {
  assert.ok(errorsFor((f) => { f.transitions[0].expected.eventIds = []; }).some((e) => e.includes("needs one event")));
  assert.ok(errorsFor((f) => { f.events[0].causationId = f.events[1].causationId; }).some((e) => e.includes("event binding")));
});

test("correction and NCR references must originate at the graded IR", () => {
  assert.ok(errorsFor((f) => { f.facts.records.find((r) => r.ref.recordId.endsWith("0006")).predecessorIrId = f.facts.records[0].ref.recordId; }).some((e) => e.includes("linked correction IR")));
  assert.ok(errorsFor((f) => { f.facts.ncrs[0].originIrId = f.facts.records[0].ref.recordId; }).some((e) => e.includes("linked NCR")));
});

test("A and B cannot reuse one accepted quantity identity", () => {
  assert.ok(errorsFor((f) => { f.transitions.find((t) => t.id === "SITE-GRADE-B").expected.acceptedQuantityRef = structuredClone(f.transitions.find((t) => t.id === "SITE-GRADE-A").expected.acceptedQuantityRef); }).some((e) => e.includes("accepted-quantity identity is reused")));
});

test("a new grade key after a completed decision cannot create a second NCR", () => {
  assert.ok(errorsFor((f) => { f.completedCommands[0].target = structuredClone(f.transitions.find((t) => t.id === "SITE-GRADE-D").inputs.command.target); }).some((e) => e.includes("SITE-GRADE-D: derived outcome is denied")));
});

test("grade decision is an immutable distinct ref with actor, time, source drawing and exact evidence", () => {
  for (const change of [
    (f) => { f.facts.gradeDecisions[0].actorId = f.facts.records[0].submittedByActorId; },
    (f) => { f.facts.gradeDecisions[0].inspectedAt = "2026-10-23T10:00:00+03:00"; },
    (f) => { f.facts.gradeDecisions[0].drawingRef.businessVersion = 3; },
    (f) => { f.facts.gradeDecisions[0].evidenceRefs[0].checksumSha256 = "b".repeat(64); },
    (f) => { f.facts.gradeDecisions[0].ref.recordId = f.facts.records[0].ref.recordId; },
    (f) => { f.events[1].payload.result.recordId = f.facts.records[1].ref.recordId; }
  ]) assert.ok(errorsFor(change).some((e) => e.includes("grade decision") || e.includes("event binding")));
});

test("grade requires an exact linked inspection photo while preserving its Consultant source scope", () => {
  const fixture = readFixture();
  assert.notEqual(fixture.facts.inspectionEvidence[0].evidence.scope.companyId, fixture.facts.scope.companyId);
  assert.deepEqual(validateSiteContracts(), []);
  assert.ok(errorsFor((f) => { f.transitions.find((t) => t.id === "SITE-GRADE-A").inputs.command.evidenceRefs.pop(); }).some((e) => e.includes("derived outcome is denied")));
  assert.ok(errorsFor((f) => { f.facts.inspectionEvidence[0].irRef.recordId = f.facts.records[0].ref.recordId; }).some((e) => e.includes("derived outcome is denied")));
  assert.ok(errorsFor((f) => { f.facts.inspectionEvidence[0].evidence.scope.companyId = f.facts.contract.contractorCompanyId; }).some((e) => e.includes("Consultant source")));
  assert.ok(errorsFor((f) => { f.facts.inspectionEvidence[0].evidence.owningBusinessVersion.recordType = "inspection-request"; }).some((e) => e.includes("Consultant source")));
});

test("Grade B open condition and accepted quantities derive from distinct source decisions", () => {
  for (const change of [
    (f) => { f.facts.gradeDecisions[1].conditions = []; },
    (f) => { f.facts.gradeDecisions[1].conditions[0].status = "closed"; },
    (f) => { f.facts.acceptedQuantities[0].decisionRef = structuredClone(f.facts.gradeDecisions[1].ref); },
    (f) => { f.facts.acceptedQuantities[0].verifiedQuantity = 0; },
    (f) => { f.facts.gradeDecisions[2].acceptedQuantityRef = structuredClone(f.facts.acceptedQuantities[0].ref); }
  ]) assert.notDeepEqual(errorsFor(change), []);
});

test("a second decision for an original IR cannot overwrite its grade", () => {
  assert.ok(errorsFor((f) => { const copy = structuredClone(f.facts.gradeDecisions[0]); copy.ref.recordId = "81000000-0000-0000-0000-000000000099"; f.facts.gradeDecisions.push(copy); }).some((e) => e.includes("original grade overwritten")));
});

test("command results publish exact operative refs and retries reuse the stored result", () => {
  assert.ok(errorsFor((f) => { delete f.transitions.find((t) => t.id === "SITE-GRADE-A").expected.result.acceptedQuantityRef; }).some((e) => e.includes("result must publish")));
  assert.ok(errorsFor((f) => { f.transitions.find((t) => t.id === "SITE-GRADE-D-RETRY").expected.result.linkedNcrRef.recordId = f.facts.ncrs[0].ref.recordId; }).some((e) => e.includes("historical retry")));
  assert.ok(errorsFor((f) => { f.transitions.find((t) => t.id === "SITE-NCR-CLOSE").expected.result.acceptedQuantityRef = structuredClone(f.facts.acceptedQuantities[0].ref); }).some((e) => e.includes("result must publish")));
});

test("public OpenAPI selectors accept exact FileVersion IDs and reject internal pins or authority fields", () => {
  const directory = mkdtempSync(join(tmpdir(), "site-api-review-"));
  try {
    const output = join(directory, "site.json");
    execFileSync(process.execPath, ["./node_modules/@redocly/cli/bin/cli.js", "bundle", "openapi/phases/site.yaml", "--output", output], { cwd: new URL("..", import.meta.url), stdio: "pipe" });
    const document = JSON.parse(readFileSync(output, "utf8"));
    assert.ok(document.paths["/site/inspection-requests/{inspectionRequestId}/grades"].post.responses["404"]);
    assert.ok(document.paths["/site/daily-reports/{dailyReportId}/commands:revise"]?.post);
    const ajv = new Ajv2020({ strict: false, allErrors: true });
    addFormats(ajv);
    const validate = (name, value) => ajv.compile({ $schema: "https://json-schema.org/draft/2020-12/schema", components: { schemas: document.components.schemas }, $ref: `#/components/schemas/${name}` })(value);
    assert.equal(validate("UploadDailyProgressReportPhoto", { file: "synthetic-image" }), false);
    assert.equal(validate("UploadDailyProgressReportPhoto", { file: "synthetic-image", businessVersion: 2 }), true);
    assert.equal(validate("UploadDailyProgressReportPhoto", { file: "synthetic-image", businessVersion: 0 }), false);
    const dailyReportRevision = {
      reportId: "81000000-0000-0000-0000-000000000001",
      contractId: "82000000-0000-0000-0000-000000000001",
      reportDate: "2026-10-27",
      weather: "Clear and dry",
      labourCount: 12,
      equipment: [],
      completedActivities: [],
      ongoingActivities: [],
      issues: [],
      delays: [],
      photoFileVersionIds: [],
      issue: true,
      correctionReason: "Corrected labour count after reconciliation.",
    };
    assert.equal(validate("ReviseDailyProgressReportCommand", dailyReportRevision), true);
    assert.equal(validate("ReviseDailyProgressReportCommand", { ...dailyReportRevision, correctionReason: " \t " }), false);
    const fixture = readFixture();
    const command = fixture.transitions[0].inputs.command;
    const submit = { target: command.target, contractId: command.contractId, evidenceFileVersionIds: command.evidenceRefs.map((ref) => ref.fileVersionId), workItemRef: command.workItemRef, locationGrid: command.locationGrid, activity: command.activity, discipline: command.discipline, inspectionType: command.inspectionType, drawingRef: command.drawingRef };
    assert.equal(validate("SubmitInspectionRequestCommand", submit), true);
    for (const privateField of ["objectVersionId", "checksumSha256", "inputFingerprint", "actorId", "companyId", "grantId"]) assert.equal(validate("SubmitInspectionRequestCommand", { ...submit, [privateField]: "forged" }), false);
    const gradeCommand = fixture.transitions.find((item) => item.id === "SITE-GRADE-C").inputs.command;
    const drawing = gradeCommand.evidenceRefs.find((ref) => ref.owningBusinessVersion.recordType === "shop-drawing");
    const photo = gradeCommand.evidenceRefs.find((ref) => ref.owningBusinessVersion.recordType === "inspection-evidence");
    const grade = { target: gradeCommand.target, contractId: command.contractId, drawingRef: drawing.owningBusinessVersion, inspectionPhotoFileVersionIds: [photo.fileVersionId], grade: "C", reason: "Correction required" };
    assert.equal(validate("GradeCInspectionCommand", grade), true);
    assert.equal(validate("GradeCInspectionCommand", { ...grade, reason: undefined }), false);
    assert.equal(validate("GradeCInspectionCommand", { ...grade, grade: "A" }), false);
    assert.equal(validate("GradeCInspectionCommand", { ...grade, actorId: "forged" }), false);
    assert.equal(validate("CloseNcrCommand", { target: fixture.transitions.at(-1).inputs.command.target, contractId: command.contractId, evidenceFileVersionIds: submit.evidenceFileVersionIds, reason: "Reviewed" }), true);
    const submitExample = document.paths["/site/inspection-requests"].post.requestBody.content["application/json"].examples.syntheticSubmit.value;
    const gradeExample = document.paths["/site/inspection-requests/{inspectionRequestId}/grades"].post.requestBody.content["application/json"].examples.syntheticGradeC.value;
    const closeExample = document.paths["/site/ncrs/{ncrId}/closure"].post.requestBody.content["application/json"].examples.syntheticClose.value;
    const resultExample = document.components.responses.CommandAccepted.content["application/json"].examples.syntheticGradeB.value;
    assert.equal(validate("SubmitInspectionRequestCommand", submitExample), true);
    assert.equal(validate("GradeCInspectionCommand", gradeExample), true);
    assert.equal(validate("GradeDInspectionCommand", { ...gradeExample, grade: "D" }), true);
    assert.equal(validate("GradeDInspectionCommand", { ...gradeExample, grade: "D", severity: "critical" }), false);
    assert.equal(gradeExample.inspectionPhotoFileVersionIds.length, 1);
    assert.equal(validate("CloseNcrCommand", closeExample), true);
    assert.equal(validate("CommandResult", resultExample), true);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("Site command center daily-report listing is read-only and exposes metadata only", () => {
  const source = readFileSync(new URL("../openapi/phases/site.yaml", import.meta.url), "utf8");
  assert.match(source, /\/contracts\/\{contractId\}\/site\/daily-reports:\n\s+get:/);
  assert.match(source, /operationId: listScopedDailyProgressReports/);
  assert.match(source, /DailyProgressReportSummary:[\s\S]*?required: \[ref, reportDate, state, submittedAt\]/);
  assert.doesNotMatch(source.slice(source.indexOf("    DailyProgressReportSummary:"), source.indexOf("    DailyProgressReportCommand:")), /content:|fileVersionId/);
});

test("Site meeting history includes only safe open action summaries for the command center", () => {
  const source = readFileSync(new URL("../openapi/phases/site.yaml", import.meta.url), "utf8");
  assert.match(source, /SiteMeetingMinutesSummary:[\s\S]*?required: \[ref, contractId, meetingType, meetingDate, issuedAt, openActions, supersedesMinutesRef\]/);
  assert.match(source, /SiteMeetingOpenActionSummary:[\s\S]*?required: \[ref, title, ownerAccountId, dueDate, state\]/);
  const actionSchema = source.slice(source.indexOf("    SiteMeetingOpenActionSummary:"), source.indexOf("    SiteMeetingMinutesProjection:"));
  assert.doesNotMatch(actionSchema, /fileVersionId|storageKey|completionEvidence/);
});

test("Contractor drawing OpenAPI covers private proposal upload, scoped reads, submission, and approval", () => {
  const directory = mkdtempSync(join(tmpdir(), "site-contractor-drawing-contract-"));
  try {
    const output = join(directory, "site.json");
    execFileSync(process.execPath, ["./node_modules/@redocly/cli/bin/cli.js", "bundle", "openapi/phases/site.yaml", "--output", output], {
      cwd: new URL("..", import.meta.url),
      stdio: "pipe",
    });
    const document = JSON.parse(readFileSync(output, "utf8"));
    const uploadPath = "/contracts/{contractId}/site/contractor-drawings/{drawingId}/evidence";
    assert.ok(document.paths[uploadPath]?.post, "proposal-bound PDF upload must be public contract coverage");
    const aggregateOutput = join(directory, "aggregate.json");
    execFileSync(process.execPath, ["./node_modules/@redocly/cli/bin/cli.js", "bundle", "openapi/v1.yaml", "--output", aggregateOutput], {
      cwd: new URL("..", import.meta.url),
      stdio: "pipe",
    });
    const aggregate = JSON.parse(readFileSync(aggregateOutput, "utf8"));
    const aggregateUploadPath = `/api/v1${uploadPath}`;
    assert.ok(aggregate.paths[aggregateUploadPath]?.post, "proposal-bound PDF upload must be registered with the aggregate /api/v1 prefix");
    for (const path of [
      "/contracts/{contractId}/site/contractor-drawing-options",
      "/contracts/{contractId}/site/contractor-drawing-history",
      "/contracts/{contractId}/site/contractor-drawing-escalations",
      "/contracts/{contractId}/site/contractor-drawings/review-queue",
      "/contracts/{contractId}/site/contractor-drawings/{drawingId}",
      "/site/contractor-drawings",
      "/site/contractor-drawings/{drawingId}/commands:review",
    ])
      assert.ok(document.paths[path], `missing Contractor drawing contract path ${path}`);

    const ajv = new Ajv2020({ strict: false, allErrors: true });
    addFormats(ajv);
    const validate = (name, value) =>
      ajv.compile({
        $schema: "https://json-schema.org/draft/2020-12/schema",
        components: { schemas: document.components.schemas },
        $ref: `#/components/schemas/${name}`,
      })(value);
    const fixture = readFixture();
    const drawing = fixture.facts.drawings[0];
    const target = { recordType: "shop-drawing", recordId: "20000000-0000-0000-0000-000000000099", businessVersion: 1 };
    const designRevisionRef = {
      recordType: "design-drawing-revision",
      recordId: "31000000-0000-0000-0000-000000000001",
      businessVersion: 1,
    };
    const submit = {
      target,
      contractId: fixture.facts.contract.ref.recordId,
      designRevisionRef,
      fileVersionId: drawing.evidence.fileVersionId,
      discipline: drawing.discipline,
      drawingNumber: "S-101",
      title: "Footing layout",
    };
    assert.equal(validate("SubmitContractorDrawingCommand", submit), true);
    for (const privateField of ["objectVersionId", "storageKey", "actorId", "companyId", "ownerVersion"])
      assert.equal(validate("SubmitContractorDrawingCommand", { ...submit, [privateField]: "forged" }), false);
    const negativeTarget = { recordType: "shop-drawing", recordId: fixture.ids.rejectedDrawingId, businessVersion: 1 };
    const parentReviewRef = { recordType: "site-contractor-drawing-review", recordId: fixture.ids.drawingReviewId, businessVersion: 1 };
    const revision = {
      ...submit,
      target: { recordType: "shop-drawing", recordId: fixture.ids.revisedDrawingId, businessVersion: 1 },
      parentReviewRef,
    };
    assert.equal(validate("SubmitContractorDrawingCommand", revision), true);
    assert.equal(validate("SubmitContractorDrawingCommand", { ...revision, parentReviewRef: { ...parentReviewRef, businessVersion: 2 } }), false);
    const drawingOptions = {
      data: {
        items: [{ discipline: "Structural", designRevisionRef }],
        resubmissionOptions: [
          {
            parentReviewRef,
            decision: "revise-and-resubmit",
            reason: "Update the reinforcement schedule.",
            discipline: "Structural",
            drawingNumber: "S-101",
            title: "Footing layout",
            seriesRevision: 1,
          },
        ],
      },
    };
    assert.equal(validate("SiteContractorDrawingOptions", drawingOptions), true);
    assert.equal(
      validate("SiteContractorDrawingOptions", {
        ...drawingOptions,
        data: { ...drawingOptions.data, resubmissionOptions: [{ ...drawingOptions.data.resubmissionOptions[0], decision: "approved-for-field" }] },
      }),
      false,
    );
    const drawingHistory = {
      data: {
        items: [{
          drawingRef: target,
          evidenceFileVersionId: drawing.evidence.fileVersionId,
          reviewRef: parentReviewRef,
          disputeRef: null,
          disputeStatus: null,
          disputeSubmittedAt: null,
          decision: "revise-and-resubmit",
          reason: "Update the reinforcement schedule.",
          discipline: "Structural",
          drawingNumber: "S-101",
          title: "Footing layout",
          seriesRevision: 1,
          rejectionNumber: 1,
          warningIssued: true,
          decidedAt: "2026-10-26T10:30:00Z",
        }],
      },
    };
    assert.equal(validate("SiteContractorDrawingHistory", drawingHistory), true);
    assert.equal(validate("SiteContractorDrawingHistory", { ...drawingHistory, data: { items: [{ ...drawingHistory.data.items[0], decision: "approved-for-field" }] } }), false);
    const escalationHistory = [1, 2, 3].map((rejectionNumber) => ({
      ...drawingHistory.data.items[0],
      drawingRef: { ...target, recordId: `20000000-0000-0000-0000-00000000000${rejectionNumber}` },
      reviewRef: { ...parentReviewRef, recordId: `30000000-0000-0000-0000-00000000000${rejectionNumber}` },
      seriesRevision: rejectionNumber,
      rejectionNumber,
      warningIssued: rejectionNumber <= 2,
    }));
    const escalation = {
      drawingRef: escalationHistory[2].drawingRef,
      reviewRef: escalationHistory[2].reviewRef,
      decision: escalationHistory[2].decision,
      reason: escalationHistory[2].reason,
      discipline: escalationHistory[2].discipline,
      drawingNumber: escalationHistory[2].drawingNumber,
      title: escalationHistory[2].title,
      seriesRevision: escalationHistory[2].seriesRevision,
      rejectionNumber: escalationHistory[2].rejectionNumber,
      warningIssued: escalationHistory[2].warningIssued,
      decidedAt: escalationHistory[2].decidedAt,
      history: escalationHistory,
    };
    assert.equal(validate("SiteContractorDrawingEscalations", { data: { items: [escalation] } }), true);
    assert.equal(validate("SiteContractorDrawingEscalations", { data: { items: [{ ...escalation, warningIssued: true }] } }), false);
    assert.equal(validate("SiteContractorDrawingEscalations", { data: { items: [{ ...escalation, history: [] }] } }), false);
    const approval = { target, decision: "approved-for-field", reason: "Current source reviewed for field use." };
    assert.equal(validate("ApproveContractorDrawingCommand", approval), true);
    assert.equal(validate("ApproveContractorDrawingCommand", { ...approval, target: negativeTarget, decision: "rejected" }), true);
    assert.equal(validate("ApproveContractorDrawingCommand", { ...approval, target: negativeTarget, decision: "revise-and-resubmit" }), true);
    assert.equal(validate("ApproveContractorDrawingCommand", { ...approval, target: negativeTarget, decision: "penalty-pending" }), false);
    assert.equal(validate("ApproveContractorDrawingCommand", { ...approval, penaltyAmount: 1 }), false);
    assert.equal(validate("ApproveContractorDrawingCommand", { ...approval, actorId: "forged" }), false);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("continuous SLA derives supplied hours and only exact Owner-verified outage time", () => {
  const fixture = readFixture();
  assert.equal(fixture.facts.contract.slaHours.standard, 24);
  assert.equal(fixture.facts.inspectionClocks[1].adjustedDueAt, "2026-10-23T09:00:00+03:00");
  for (const change of [
    (f) => { f.facts.contract.slaHours.standard = 12; },
    (f) => { f.facts.outages[0].verifiedByActorId = f.facts.users[0].id; },
    (f) => { f.facts.outages[0].evidence.fileVersionId = f.ids.otherFileId; f.facts.outages[0].evidence.owningBusinessVersion.recordId = f.facts.records[0].ref.recordId; },
    (f) => { f.facts.inspectionClocks[1].verifiedOutageIds = []; },
    (f) => { f.facts.inspectionClocks[1].adjustedDueAt = f.facts.inspectionClocks[1].originalDueAt; }
  ]) assert.notDeepEqual(errorsFor(change), []);
});

test("overdue notice, four-hour RE opportunity and consultant breach remain distinct", () => {
  for (const change of [
    (f) => { f.facts.inspectionClocks[2].status = "breached"; },
    (f) => { f.facts.inspectionClocks[1].escalationDueAt = "2026-10-23T12:00:00+03:00"; },
    (f) => { f.facts.inspectionClocks[1].notifiedRoles = ["resident-engineer"]; },
    (f) => { f.facts.breaches[0].responsibleCompanyId = f.facts.contract.contractorCompanyId; },
    (f) => { f.facts.breaches[0].irRef = structuredClone(f.facts.inspectionClocks[2].irRef); }
  ]) assert.notDeepEqual(errorsFor(change), []);
});

test("manual NCR remains independent of Grade D and corrective response has current Contractor authority", () => {
  for (const change of [
    (f) => { f.facts.ncrs[2].origin = "grade-d"; },
    (f) => { f.facts.ncrs[0].originIrId = f.facts.records[0].ref.recordId; },
    (f) => { f.facts.grants.find((g) => g.roleId === "contractor-site-manager").status = "revoked"; },
    (f) => { f.facts.ncrResponses[0].actorId = f.facts.users[1].id; },
    (f) => { f.facts.ncrResponses[0].late = true; },
    (f) => { f.facts.ncrResponses[0].evidenceRefs[0].owningBusinessVersion.recordId = f.facts.records[0].ref.recordId; }
  ]) assert.notDeepEqual(errorsFor(change), []);
});

test("NCR closure needs a reasoned response and cannot close inspection-required Grade D work prematurely", () => {
  for (const change of [
    (f) => { f.facts.ncrs[2].responseRef = structuredClone(f.facts.gradeDecisions[0].ref); },
    (f) => { f.facts.ncrs[2].state = "open"; },
    (f) => { f.facts.ncrs[2].requiresInspection = true; },
    (f) => { f.facts.ncrs[2].discipline = "Architectural"; },
    (f) => { f.transitions.find((t) => t.id === "SITE-NCR-CLOSE").inputs.command.reason = undefined; },
    (f) => { const t = f.transitions.find((t) => t.id === "SITE-NCR-CLOSE"); t.inputs.command.target = structuredClone(f.facts.ncrs[0].ref); t.inputs.command.businessVersion = structuredClone(f.facts.ncrs[0].ref); }
  ]) assert.ok(errorsFor(change).some((e) => e.includes("SITE-NCR-CLOSE: derived outcome is denied")));
});

test("dependent grading needs its own decision after the predecessor's exact accepted grade", () => {
  const fixture = readFixture();
  const released = fixture.transitions.find((t) => t.id === "SITE-DEPENDENT-GRADE-RELEASED");
  const predecessor = fixture.transitions.find((t) => t.id === "SITE-GRADE-A");
  assert.equal(released.expected.outcome, "committed");
  assert.equal(released.inputs.command.target.businessVersion, 1);
  assert.equal(released.inputs.command.expectedConcurrencyVersion, 2);
  assert.notEqual(released.expected.operativeDecisionRef.recordId, predecessor.expected.operativeDecisionRef.recordId);
  assert.notEqual(released.expected.acceptedQuantityRef.recordId, predecessor.expected.acceptedQuantityRef.recordId);
  for (const change of [
    (f) => { f.facts.predecessorReleases = []; },
    (f) => { f.facts.predecessorReleases[0].operativeDecisionRef = structuredClone(f.transitions.find((t) => t.id === "SITE-GRADE-D").expected.operativeDecisionRef); },
    (f) => { f.facts.predecessorReleases[0].releasedAt = "2026-10-23T10:00:00+03:00"; }
  ]) assert.ok(errorsFor(change).some((e) => e.includes("SITE-DEPENDENT-GRADE-RELEASED: derived outcome is denied")));
  assert.ok(errorsFor((f) => { f.transitions.find((t) => t.id === "SITE-DEPENDENT-GRADE-RELEASED").inputs.command.expectedConcurrencyVersion = 1; }).some((e) => e.includes("SITE-DEPENDENT-GRADE-RELEASED: derived outcome is denied")));
});

test("Grade C dispute and premature-IR history retain their original decision without changing it", () => {
  const fixture = readFixture();
  assert.equal(fixture.facts.gradeDisputes[0].status, "submitted");
  assert.equal(fixture.facts.prematureIrHistory[0].decisionRef.recordId, fixture.transitions.find((t) => t.id === "SITE-GRADE-C").expected.operativeDecisionRef.recordId);
  for (const change of [
    (f) => { f.facts.gradeDisputes[0].originalDecisionRef = structuredClone(f.transitions.find((t) => t.id === "SITE-GRADE-A").expected.operativeDecisionRef); },
    (f) => { f.facts.grants.find((g) => g.roleId === "contractor-site-manager").status = "revoked"; },
    (f) => { f.facts.gradeDisputes[0].evidenceRefs[0].fileVersionId = f.ids.otherFileId; },
    (f) => { f.facts.prematureIrHistory[0].reason = "Ready for inspection"; },
    (f) => { f.facts.prematureIrHistory[0].decisionRef = structuredClone(f.transitions.find((t) => t.id === "SITE-GRADE-D").expected.operativeDecisionRef); }
  ]) assert.notDeepEqual(errorsFor(change), []);
});

test("one FileVersion ID keeps its original owner, scope and hash across every phase reference", () => {
  for (const change of [
    (f) => { f.facts.drawings[0].evidence.owningBusinessVersion.recordId = f.facts.records[0].ref.recordId; },
    (f) => { f.facts.ncrs[0].evidenceRefs[0].checksumSha256 = "e".repeat(64); },
    (f) => { f.facts.gradeDisputes[0].evidenceRefs[0].scope.companyId = f.facts.project.ownerCompanyId; },
    (f) => { f.facts.outages[0].evidence.fileVersionId = f.facts.drawings[0].evidence.fileVersionId; }
  ]) assert.notDeepEqual(errorsFor(change), []);
});

test("Site team changes and commencement require the exact approved member and CV version", () => {
  const directory = mkdtempSync(join(tmpdir(), "site-team-approval-contract-"));
  try {
    const output = join(directory, "site.json");
    execFileSync(process.execPath, ["./node_modules/@redocly/cli/bin/cli.js", "bundle", "openapi/phases/site.yaml", "--output", output], { cwd: new URL("..", import.meta.url), stdio: "pipe" });
    const document = JSON.parse(readFileSync(output, "utf8"));
    const ajv = new Ajv2020({ strict: false, allErrors: true });
    addFormats(ajv);
    const validateChange = ajv.compile({ components: { schemas: document.components.schemas }, $ref: "#/components/schemas/SiteTeamChangeRequest" });
    const validateCommencement = ajv.compile({ components: { schemas: document.components.schemas }, $ref: "#/components/schemas/SiteTeamCommencementCommand" });
    const change = { contract_id: "50000000-0000-4000-8000-000000000001", member_id: "60000000-0000-4000-8000-000000000001", team_version: 2, name: "Synthetic Engineer", role: "Site Engineer", cv_file_version_id: "70000000-0000-4000-8000-000000000001", cv_version: 1, change_type: "replacement", replaces_member_id: "60000000-0000-4000-8000-000000000002", reason: "Synthetic staffing update" };
    assert.equal(validateChange(change), true, JSON.stringify(validateChange.errors));
    const command = { member_id: change.member_id, team_version: change.team_version, approval_id: "80000000-0000-4000-8000-000000000001", approval_version: 1 };
    assert.equal(validateCommencement(command), true, JSON.stringify(validateCommencement.errors));
    for (const field of ["approval_id", "approval_version", "team_version"]) {
      const invalid = { ...command };
      delete invalid[field];
      assert.equal(validateCommencement(invalid), false, `${field} must bind the exact Consultant approval`);
    }
  } finally { rmSync(directory, { recursive: true, force: true }); }
});

test("synthetic Site commencement is denied for missing, rejected, stale or foreign team approvals", () => {
  assert.deepEqual(validateSiteContracts(), []);
  for (const change of [
    (f) => { f.facts.teamChange.approval.decision = "rejected"; f.facts.teamChange.commencement.allowed = true; },
    (f) => { f.facts.teamChange.approval.memberId = "61000000-0000-0000-0000-000000000099"; f.facts.teamChange.commencement.allowed = true; },
    (f) => { f.facts.teamChange.approval.teamVersion += 1; },
    (f) => { f.facts.teamChange.approval.cvFileVersionId = "62000000-0000-0000-0000-000000000099"; },
    (f) => { f.facts.teamChange.approval.cvVersion += 1; f.facts.teamChange.commencement.allowed = true; },
    (f) => { f.facts.teamChange.commencement.approvalVersion += 1; },
    (f) => { f.facts.teamChange.contractId = "10000000-0000-0000-0000-000000000099"; },
  ]) assert.notDeepEqual(errorsFor(change), []);
});

test("committed transitions increment separate business and concurrency versions; denied paths have no mutation", () => {
  for (const change of [
    (f) => { f.facts.stateChanges.find((c) => c.sourceCommandId === f.transitions.find((t) => t.id === "SITE-GRADE-A").inputs.command.commandId).toState = "accepted-with-conditions"; },
    (f) => { f.facts.stateChanges.find((c) => c.sourceCommandId === f.transitions.find((t) => t.id === "SITE-DEPENDENT-GRADE-RELEASED").inputs.command.commandId).toConcurrencyVersion = 2; },
    (f) => { f.facts.stateChanges.find((c) => c.sourceCommandId === f.transitions[0].inputs.command.commandId).resultRef.businessVersion = 3; },
    (f) => { f.events[0].payload.result.businessVersion = 1; },
    (f) => { f.facts.stateChanges.push({ ...structuredClone(f.facts.stateChanges[0]), sourceCommandId: f.transitions.find((t) => t.id === "SITE-DEPENDENT-GRADE").inputs.command.commandId }); }
  ]) assert.notDeepEqual(errorsFor(change), []);
});

test("proposed Site CV upload documents its scoped authentication and error responses", () => {
  const openApi = readFileSync(new URL("../openapi/phases/site.yaml", import.meta.url), "utf8");
  const start = openApi.indexOf("  /contracts/{contractId}/site/team-members/{memberId}/cv:");
  assert.notEqual(start, -1);
  const end = openApi.indexOf("\n  /", start + 1);
  const operation = openApi.slice(start, end);
  assert.match(operation, /'401': \{ \$ref: '#\/components\/responses\/Unauthenticated' \}/);
  assert.match(openApi, /    Unauthenticated:\n/);
});

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import test from "node:test";

import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";

const readJson = (url) => JSON.parse(readFileSync(url, "utf8"));

function bundleSiteOpenApi() {
  const directory = mkdtempSync(join(tmpdir(), "site-meeting-minutes-openapi-"));
  const output = join(directory, "site.json");
  const cli = fileURLToPath(new URL("../node_modules/@redocly/cli/bin/cli.js", import.meta.url));
  try {
    execFileSync(process.execPath, [cli, "bundle", "openapi/phases/site.yaml", "--output", output, "--ext", "json"], {
      cwd: new URL("..", import.meta.url),
      stdio: "pipe",
    });

    return { api: JSON.parse(readFileSync(output, "utf8")), directory };
  } catch (error) {
    rmSync(directory, { recursive: true, force: true });
    throw error;
  }
}

test("Site meeting-minute commands and committed events preserve opaque references without legal effect", () => {
  const fixture = readJson(new URL("../fixtures/site-meeting-minutes.fixture.json", import.meta.url));
  const ajv = new Ajv2020({ allErrors: true, strict: true });
  addFormats(ajv);
  for (const name of readdirSync(new URL("../schemas", import.meta.url)).filter((name) => name.endsWith(".json")).sort()) {
    ajv.addSchema(readJson(new URL(`../schemas/${name}`, import.meta.url)));
  }
  const validateCommand = ajv.getSchema("https://blueprint-authority.local/contracts/site-contracts/v1#/$defs/SiteMeetingMinutesCommand");
  const validateEvent = ajv.getSchema("https://blueprint-authority.local/contracts/site-contracts/v1#/$defs/SiteMeetingCommittedEvent");
  const validateReadEnvelope = ajv.getSchema("https://blueprint-authority.local/contracts/site-contracts/v1#/$defs/SiteMeetingMinutesReadEnvelope");
  const validateHistoryEnvelope = ajv.getSchema("https://blueprint-authority.local/contracts/site-contracts/v1#/$defs/SiteMeetingMinutesHistoryEnvelope");
  assert.ok(validateCommand);
  assert.ok(validateEvent);
  assert.ok(validateReadEnvelope);
  assert.ok(validateHistoryEnvelope);
  assert.equal(validateCommand(fixture.issueCommand), true, JSON.stringify(validateCommand.errors));
  assert.equal(validateCommand(fixture.followUpCommand), true, JSON.stringify(validateCommand.errors));
  assert.equal(validateCommand(fixture.completeActionCommand), true, JSON.stringify(validateCommand.errors));
  assert.equal(validateEvent(fixture.issueEvent), true, JSON.stringify(validateEvent.errors));
  assert.equal(validateEvent(fixture.followUpEvent), true, JSON.stringify(validateEvent.errors));
  assert.equal(validateEvent(fixture.completeActionEvent), true, JSON.stringify(validateEvent.errors));
  assert.equal(validateReadEnvelope(fixture.readMinutesResponse), true, JSON.stringify(validateReadEnvelope.errors));
  const completedMinutes = structuredClone(fixture.readMinutesResponse);
  completedMinutes.data.item.actions[0].state = "completed";
  completedMinutes.data.item.actions[0].completionEvidenceFileVersionIds = ["a7000000-0000-0000-0000-000000000002"];
  completedMinutes.data.item.actions[0].completedAt = "2026-10-27T12:30:00.000Z";
  assert.equal(validateReadEnvelope(completedMinutes), true, JSON.stringify(validateReadEnvelope.errors));
  const openActionWithPrematureEvidence = structuredClone(fixture.readMinutesResponse);
  openActionWithPrematureEvidence.data.item.actions[0].completionEvidenceFileVersionIds = ["a7000000-0000-0000-0000-000000000002"];
  assert.equal(validateReadEnvelope(openActionWithPrematureEvidence), false);
  const completedActionWithoutEvidence = structuredClone(completedMinutes);
  completedActionWithoutEvidence.data.item.actions[0].completionEvidenceFileVersionIds = [];
  assert.equal(validateReadEnvelope(completedActionWithoutEvidence), false);
  const readWithPrivateStorageField = structuredClone(fixture.readMinutesResponse);
  readWithPrivateStorageField.data.item.actions[0].objectKey = "private/internal-key";
  assert.equal(validateReadEnvelope(readWithPrivateStorageField), false);
  assert.equal(validateHistoryEnvelope(fixture.historyMinutesResponse), true, JSON.stringify(validateHistoryEnvelope.errors));
  const historyWithPrivateAccountField = structuredClone(fixture.historyMinutesResponse);
  historyWithPrivateAccountField.data.items[0].issuedByAccountId = "a4000000-0000-0000-0000-000000000001";
  assert.equal(validateHistoryEnvelope(historyWithPrivateAccountField), false);
  assert.notEqual(fixture.followUpCommand.meetingMinutesRef.recordId, fixture.followUpCommand.supersedesMinutesRef.recordId);
  assert.equal(fixture.followUpEvent.source.recordId, fixture.followUpCommand.supersedesMinutesRef.recordId);
  assert.equal(fixture.followUpEvent.payload.result.recordId, fixture.followUpCommand.meetingMinutesRef.recordId);
  const followUpWithWrongPredecessorType = structuredClone(fixture.followUpCommand);
  followUpWithWrongPredecessorType.supersedesMinutesRef.recordType = "ncr";
  assert.equal(validateCommand(followUpWithWrongPredecessorType), false);
  const issueWithWrongRecordType = structuredClone(fixture.issueCommand);
  issueWithWrongRecordType.meetingMinutesRef.recordType = "ncr";
  assert.equal(validateCommand(issueWithWrongRecordType), false);
  const issueWithWrongActionType = structuredClone(fixture.issueCommand);
  issueWithWrongActionType.actions[0].ref.recordType = "inspection-request";
  assert.equal(validateCommand(issueWithWrongActionType), false);
  const completionWithWrongActionType = structuredClone(fixture.completeActionCommand);
  completionWithWrongActionType.actionRef.recordType = "inspection-request";
  assert.equal(validateCommand(completionWithWrongActionType), false);
  const completionWithoutEvidence = structuredClone(fixture.completeActionCommand);
  completionWithoutEvidence.completionEvidenceFileVersionIds = [];
  assert.equal(validateCommand(completionWithoutEvidence), false);
  const completionWithWrongMinutesType = structuredClone(fixture.completeActionCommand);
  completionWithWrongMinutesType.meetingMinutesRef.recordType = "ncr";
  assert.equal(validateCommand(completionWithWrongMinutesType), false);
  const issueEventWithActionSource = structuredClone(fixture.issueEvent);
  issueEventWithActionSource.source.recordType = "site-meeting-action";
  assert.equal(validateEvent(issueEventWithActionSource), false);
  const issueEventWithActionResult = structuredClone(fixture.issueEvent);
  issueEventWithActionResult.payload.result.recordType = "site-meeting-action";
  assert.equal(validateEvent(issueEventWithActionResult), false);
  const completionEventWithMinutesSource = structuredClone(fixture.completeActionEvent);
  completionEventWithMinutesSource.source.recordType = "site-meeting-minutes";
  assert.equal(validateEvent(completionEventWithMinutesSource), false);
  const completionEventWithMinutesResult = structuredClone(fixture.completeActionEvent);
  completionEventWithMinutesResult.payload.result.recordType = "site-meeting-minutes";
  assert.equal(validateEvent(completionEventWithMinutesResult), false);
  assert.deepEqual(fixture.issueCommand.requiredSignatureAccountIds, ["a6000000-0000-0000-0000-000000000001"]);
  assert.deepEqual(fixture.issueCommand.issuedFileVersionIds, ["a7000000-0000-0000-0000-000000000001"]);

  const siteOpenApi = readFileSync(new URL("../openapi/phases/site.yaml", import.meta.url), "utf8");
  assert.match(siteOpenApi, /^  \/site\/meeting-minutes:\n    post:/m);
  assert.match(siteOpenApi, /^  \/contracts\/\{contractId\}\/site\/meeting-minutes:\n    get:/m);
  assert.match(siteOpenApi, /^  \/site\/meeting-minutes\/\{meetingMinutesId\}:\n    get:/m);
  assert.match(siteOpenApi, /^  \/site\/meeting-minutes\/\{meetingMinutesId\}\/follow-ups:\n    post:/m);
  assert.match(siteOpenApi, /^  \/site\/meeting-minutes\/\{meetingMinutesId\}\/actions\/\{actionId\}\/commands:complete:\n    post:/m);

  const { api, directory } = bundleSiteOpenApi();
  try {
    const issueSchema = api.paths["/site/meeting-minutes"].post.requestBody.content["application/json"].schema;
    const minutesRead = api.paths["/site/meeting-minutes/{meetingMinutesId}"].get;
    const minutesHistory = api.paths["/contracts/{contractId}/site/meeting-minutes"].get;
    const followUpSchema = api.paths["/site/meeting-minutes/{meetingMinutesId}/follow-ups"].post.requestBody.content["application/json"].schema;
    const completionSchema = api.paths["/site/meeting-minutes/{meetingMinutesId}/actions/{actionId}/commands:complete"].post.requestBody.content["application/json"].schema;
    assert.deepEqual(issueSchema, { $ref: "#/components/schemas/IssueSiteMeetingMinutesCommand" });
    assert.deepEqual(minutesRead.responses["200"].content["application/json"].schema, { $ref: "#/components/schemas/SiteMeetingMinutesReadEnvelope" });
    assert.ok(minutesRead.responses["403"] && minutesRead.responses["404"]);
    assert.deepEqual(minutesHistory.responses["200"].content["application/json"].schema, { $ref: "#/components/schemas/SiteMeetingMinutesHistoryEnvelope" });
    assert.ok(minutesHistory.responses["403"] && minutesHistory.responses["404"]);
    assert.deepEqual(followUpSchema, { $ref: "#/components/schemas/FollowUpSiteMeetingMinutesCommand" });
    assert.deepEqual(completionSchema, { $ref: "#/components/schemas/CompleteSiteMeetingActionCommand" });

    const publicAjv = new Ajv2020({ allErrors: true, strict: false });
    addFormats(publicAjv);
    const openApiSchemaId = "https://blueprint-authority.local/openapi/site-meeting-minutes";
    publicAjv.addSchema({ $id: openApiSchemaId, components: api.components });
    const validateIssue = publicAjv.compile({ $ref: `${openApiSchemaId}#/components/schemas/IssueSiteMeetingMinutesCommand` });
    const validateFollowUp = publicAjv.compile({ $ref: `${openApiSchemaId}#/components/schemas/FollowUpSiteMeetingMinutesCommand` });
    const validateCompletion = publicAjv.compile({ $ref: `${openApiSchemaId}#/components/schemas/CompleteSiteMeetingActionCommand` });
    const validateRead = publicAjv.compile({ $ref: `${openApiSchemaId}#/components/schemas/SiteMeetingMinutesReadEnvelope` });
    const validateHistory = publicAjv.compile({ $ref: `${openApiSchemaId}#/components/schemas/SiteMeetingMinutesHistoryEnvelope` });
    const issueBody = fixture.issueCommand;
    const followUpBody = fixture.followUpCommand;
    const completionBody = fixture.completeActionCommand;
    assert.equal(validateIssue(issueBody), true, JSON.stringify(validateIssue.errors));
    assert.equal(validateFollowUp(followUpBody), true, JSON.stringify(validateFollowUp.errors));
    assert.equal(validateCompletion(completionBody), true, JSON.stringify(validateCompletion.errors));
    const completionWithoutPublicEvidence = structuredClone(completionBody);
    completionWithoutPublicEvidence.completionEvidenceFileVersionIds = [];
    assert.equal(validateCompletion(completionWithoutPublicEvidence), false);
    assert.equal(validateIssue(completionBody), false);
    assert.equal(validateFollowUp(issueBody), false);
    assert.equal(validateCompletion(issueBody), false);
    assert.equal(validateRead(fixture.readMinutesResponse), true, JSON.stringify(validateRead.errors));
    assert.equal(validateHistory(fixture.historyMinutesResponse), true, JSON.stringify(validateHistory.errors));
    const issueWithWrongPublicMinutesRef = structuredClone(issueBody);
    issueWithWrongPublicMinutesRef.meetingMinutesRef.recordType = "ncr";
    assert.equal(validateIssue(issueWithWrongPublicMinutesRef), false);
    const issueWithWrongPublicActionRef = structuredClone(issueBody);
    issueWithWrongPublicActionRef.actions[0].ref.recordType = "inspection-request";
    assert.equal(validateIssue(issueWithWrongPublicActionRef), false);
    const completionWithWrongPublicMinutesRef = structuredClone(completionBody);
    completionWithWrongPublicMinutesRef.meetingMinutesRef.recordType = "ncr";
    assert.equal(validateCompletion(completionWithWrongPublicMinutesRef), false);
    const completionWithWrongPublicActionRef = structuredClone(completionBody);
    completionWithWrongPublicActionRef.actionRef.recordType = "inspection-request";
    assert.equal(validateCompletion(completionWithWrongPublicActionRef), false);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

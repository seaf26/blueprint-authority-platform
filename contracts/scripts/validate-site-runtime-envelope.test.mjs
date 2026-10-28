import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";

import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";

const schemas = readdirSync(new URL("../schemas", import.meta.url))
  .filter((name) => name.endsWith(".json"))
  .sort()
  .map((name) => JSON.parse(readFileSync(new URL(`../schemas/${name}`, import.meta.url), "utf8")));

function siteCommittedEventValidator() {
  const ajv = new Ajv2020({ allErrors: true, strict: true });
  addFormats(ajv);
  for (const schema of schemas) ajv.addSchema(schema);
  const validate = ajv.getSchema("https://blueprint-authority.local/contracts/site-contracts/v1#/$defs/SiteCommittedEvent");
  assert.ok(validate, "SiteCommittedEvent schema must be registered");

  return validate;
}

test("representative inspection submission event conforms to the composed Site committed-event schema", () => {
  const validate = siteCommittedEventValidator();
  const event = {
    eventId: "a1000000-0000-0000-0000-000000000001",
    eventType: "workflow.transition.committed",
    schemaVersion: 2,
    producer: { name: "site-contract", version: "1.0.0" },
    source: { recordType: "inspection-request", recordId: "a2000000-0000-0000-0000-000000000001", businessVersion: 1 },
    scope: { projectId: "a3000000-0000-0000-0000-000000000001", contractId: "a4000000-0000-0000-0000-000000000001" },
    occurredAt: "2026-10-27T12:00:00.000Z",
    recordedAt: "2026-10-27T12:00:00.000Z",
    attribution: { actorId: "a5000000-0000-0000-0000-000000000001", organisationId: "a6000000-0000-0000-0000-000000000001", roleReference: "contractor-site-engineer" },
    correlationId: "a7000000-0000-0000-0000-000000000001",
    causationId: "a8000000-0000-0000-0000-000000000001",
    payload: {
      kind: "workflow-transition",
      transition: "site.ir.submit",
      result: { recordType: "inspection-request", recordId: "a2000000-0000-0000-0000-000000000001", businessVersion: 1 },
      evidenceRefs: [],
    },
  };

  assert.equal(validate(event), true, JSON.stringify(validate.errors));
});

test("the shared Site event envelope rejects Site-only fields outside its pinned payload", () => {
  const validate = siteCommittedEventValidator();
  const event = {
    eventId: "a1000000-0000-0000-0000-000000000011",
    eventType: "workflow.transition.committed",
    schemaVersion: 2,
    producer: { name: "site-contract", version: "1.0.0" },
    source: { recordType: "inspection-request", recordId: "a2000000-0000-0000-0000-000000000011", businessVersion: 1 },
    scope: { projectId: "a3000000-0000-0000-0000-000000000011", contractId: "a4000000-0000-0000-0000-000000000011" },
    occurredAt: "2026-10-28T12:00:00.000Z",
    recordedAt: "2026-10-28T12:00:00.000Z",
    attribution: { actorId: "a5000000-0000-0000-0000-000000000011", organisationId: "a6000000-0000-0000-0000-000000000011", roleReference: "contractor-site-engineer" },
    correlationId: "a7000000-0000-0000-0000-000000000011",
    causationId: "a8000000-0000-0000-0000-000000000011",
    payload: {
      kind: "workflow-transition",
      transition: "site.ir.submit",
      result: { recordType: "inspection-request", recordId: "a2000000-0000-0000-0000-000000000011", businessVersion: 1 },
      evidenceRefs: [],
    },
  };

  assert.equal(validate(event), true, JSON.stringify(validate.errors));
  event.payload.linkedRfiAnswerRef = { recordType: "site-rfi-answer", recordId: "a9000000-0000-0000-0000-000000000011", businessVersion: 2 };
  assert.equal(validate(event), false);
});

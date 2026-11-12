import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";

const readJson = async (path) => JSON.parse(await readFile(new URL(path, import.meta.url), "utf8"));
const validatesMilestoneVariance = (validate, event) => validate(event)
  && event.payload.plannedEnd < event.payload.reportedActualEnd
  && event.payload.reportedActualEnd <= event.payload.weekEnding;
const compileValidator = async (schemaPath) => {
  const schema = await readJson(schemaPath);
  const common = await readJson("../schemas/workflow-common.schema.json");
  const ajv = new Ajv2020({ allErrors: true, strict: false });
  addFormats(ajv);
  ajv.addSchema(common);
  return ajv.compile(schema);
};

test("P-03 source-event fixture validates and has no financial attributes", async () => {
  const fixture = await readJson("../fixtures/site-drawing-penalty-candidate-event.fixture.json");
  const validate = await compileValidator("../schemas/site-drawing-penalty-candidate-event.schema.json");

  assert.equal(validate(fixture), true, JSON.stringify(validate.errors));
  assert.deepEqual(Object.keys(fixture.payload).sort(), [
    "contractBusinessVersion", "decision", "decidedAt", "drawingRef", "kind", "reason", "rejectionNumber", "reviewRef", "seriesId", "seriesRevision",
  ].sort());
});

test("P-03 source event rejects early ordinals, invalid reference types and charge fields", async () => {
  const fixture = await readJson("../fixtures/site-drawing-penalty-candidate-event.fixture.json");
  const validate = await compileValidator("../schemas/site-drawing-penalty-candidate-event.schema.json");

  for (const mutate of [
    (event) => { event.payload.rejectionNumber = 2; },
    (event) => { event.payload.reviewRef.recordType = "shop-drawing"; },
    (event) => { event.payload.amount = 100; },
  ]) {
    const candidate = structuredClone(fixture);
    mutate(candidate);
    assert.equal(validate(candidate), false);
  }
});

test("P-04 manual NCR deadline source fixture validates without financial attributes", async () => {
  const fixture = await readJson("../fixtures/site-ncr-deadline-candidate-event.fixture.json");
  const validate = await compileValidator("../schemas/site-ncr-deadline-candidate-event.schema.json");

  assert.equal(validate(fixture), true, JSON.stringify(validate.errors));
  assert.deepEqual(Object.keys(fixture.payload).sort(), [
    "contractBusinessVersion", "deadlineRef", "effectiveDeadlineAt", "kind", "ncrRef", "origin", "originalDeadlineAt", "overdueDetectedAt", "severity",
  ].sort());
});

test("P-04 NCR deadline source event rejects non-manual origin and charge fields", async () => {
  const fixture = await readJson("../fixtures/site-ncr-deadline-candidate-event.fixture.json");
  const validate = await compileValidator("../schemas/site-ncr-deadline-candidate-event.schema.json");

  for (const mutate of [
    (event) => { event.payload.origin = "grade-d"; },
    (event) => { event.payload.amount = 100; },
    (event) => { event.source.recordType = "ncr"; },
  ]) {
    const candidate = structuredClone(fixture);
    mutate(candidate);
    assert.equal(validate(candidate), false);
  }
});

test("P-05 milestone variance source fixture validates without financial attributes", async () => {
  const fixture = await readJson("../fixtures/contract-milestone-date-variance-source-event.fixture.json");
  const validate = await compileValidator("../schemas/contract-milestone-date-variance-source-event.schema.json");

  assert.equal(validatesMilestoneVariance(validate, fixture), true, JSON.stringify(validate.errors));
  assert.deepEqual(Object.keys(fixture.payload).sort(), [
    "activityId", "correctionOfReportId", "kind", "milestoneRef", "plannedEnd", "programmeRef", "reportRef", "reportedActualEnd", "weekEnding",
  ].sort());
});

test("P-05 milestone variance source rejects no-later-than-actual and financial fields", async () => {
  const fixture = await readJson("../fixtures/contract-milestone-date-variance-source-event.fixture.json");
  const validate = await compileValidator("../schemas/contract-milestone-date-variance-source-event.schema.json");

  for (const mutate of [
    (event) => { event.payload.reportedActualEnd = event.payload.plannedEnd; },
    (event) => { event.payload.reportedActualEnd = "2026-11-16"; },
    (event) => { event.payload.amount = 100; },
  ]) {
    const candidate = structuredClone(fixture);
    mutate(candidate);
    assert.equal(validatesMilestoneVariance(validate, candidate), false);
  }
});

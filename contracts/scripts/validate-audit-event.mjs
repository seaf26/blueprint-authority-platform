import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";

const schemaPath = fileURLToPath(new URL("../schemas/audit-event.schema.json", import.meta.url));
const fixturePath = fileURLToPath(new URL("../fixtures/audit-event.fixture.json", import.meta.url));
const ajv = new Ajv2020({ allErrors: true, strict: true });
addFormats(ajv);
const validateSchema = ajv.compile(JSON.parse(readFileSync(schemaPath, "utf8")));

export function validateAuditEvent(event) {
  if (!validateSchema(event)) return false;
  if (Date.parse(event.recordedAt) < Date.parse(event.occurredAt)) return false;

  const { eventType } = event;
  const { beforeVersion, afterVersion } = event.record;
  const expectedDecision = eventType.slice("identity.access-grant.".length);
  if (event.decision !== expectedDecision) return false;
  if (beforeVersion === null) {
    return eventType === "identity.access-grant.issued" && afterVersion === 1;
  }

  return ["identity.access-grant.narrowed", "identity.access-grant.revoked"].includes(eventType)
    && afterVersion === beforeVersion + 1;
}

export function validateAuditEventFixture(fixture = JSON.parse(readFileSync(fixturePath, "utf8"))) {
  if (fixture?.fixtureId !== "FX-AUDIT-001" || fixture.synthetic !== true || !Array.isArray(fixture.events)) {
    return ["fixture must be the labelled synthetic audit-event example"];
  }

  const errors = [];
  const eventIds = new Set();
  const grantVersions = new Map();
  for (const [index, event] of fixture.events.entries()) {
    if (!validateAuditEvent(event)) {
      errors.push(`events/${index}: invalid audit event shape or version transition`);
      continue;
    }
    if (eventIds.has(event.eventId)) errors.push(`events/${index}: duplicate eventId`);
    eventIds.add(event.eventId);

    const priorVersion = grantVersions.get(event.record.recordId) ?? null;
    if (event.record.beforeVersion !== priorVersion) {
      errors.push(`events/${index}/record/beforeVersion: does not match the previous recorded version`);
    }
    grantVersions.set(event.record.recordId, event.record.afterVersion);
  }

  return errors;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const errors = validateAuditEventFixture();
  if (errors.length > 0) {
    console.error(errors.join("\n"));
    process.exitCode = 1;
  } else {
    console.log("Audit-event schema and synthetic grant-change fixture passed.");
  }
}

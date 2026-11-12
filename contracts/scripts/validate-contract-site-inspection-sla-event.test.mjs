import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";

import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";

const schemas = readdirSync(new URL("../schemas", import.meta.url))
  .filter((name) => name.endsWith(".json"))
  .sort()
  .map((name) => JSON.parse(readFileSync(new URL(`../schemas/${name}`, import.meta.url), "utf8")));

function eventValidator() {
  const ajv = new Ajv2020({ allErrors: true, strict: true });
  addFormats(ajv);
  for (const schema of schemas) ajv.addSchema(schema);
  const validate = ajv.getSchema("https://blueprint-authority.local/contracts/contracts-phase/v1#/$defs/ContractSiteInspectionSlaConfiguredEvent");
  assert.ok(validate, "ContractSiteInspectionSlaConfiguredEvent schema must be registered");
  return validate;
}

function event() {
  return {
    eventId: "ce600000-0000-0000-0000-000000000001",
    eventType: "contracts.site-inspection-sla.configured",
    schemaVersion: 1,
    aggregateType: "contract",
    aggregateId: "ce300000-0000-0000-0000-000000000001",
    scopeCompanyId: "ce100000-0000-0000-0000-000000000001",
    scopeProjectId: "ce200000-0000-0000-0000-000000000001",
    occurredAt: "2026-11-05T10:00:00.000Z",
    payload: {
      kind: "contract-business-version-published",
      result: {
        contract_id: "ce300000-0000-0000-0000-000000000001",
        contract_business_version: 2,
        contract_record_version: 2,
        standard_hours: "4.000",
        complex_hours: "12.500",
        site_activation: "Locked",
        terms_reference: {
          record_type: "contract-site-inspection-sla-terms",
          record_id: "ce800000-0000-0000-0000-000000000001",
          contract_business_version: 2,
          terms_version: 1,
        },
        audit_id: "ce700000-0000-0000-0000-000000000001",
        event_id: "ce600000-0000-0000-0000-000000000001",
      },
      attribution: {
        actorId: "ce400000-0000-0000-0000-000000000001",
        roleReference: "owner-administrator",
      },
    },
  };
}

test("the configured Site inspection SLA outbox event conforms to the Contracts event schema", () => {
  const validate = eventValidator();
  assert.equal(validate(event()), true, JSON.stringify(validate.errors));
});

test("the configured Site inspection SLA event rejects financial fields and broken event identity", () => {
  const validate = eventValidator();
  const candidate = event();
  candidate.payload.result.award_value_minor = 100000;
  assert.equal(validate(candidate), false);

  const missingIdentity = event();
  delete missingIdentity.payload.result.event_id;
  assert.equal(validate(missingIdentity), false);
});

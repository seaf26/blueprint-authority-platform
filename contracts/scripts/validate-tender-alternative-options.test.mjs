import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";

const readJson = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));

const alternativeRoutes = [
  ["GET", "api/v1/tenders/{tenderId}/bids/{bidId}/alternatives"],
  ["POST", "api/v1/tenders/{tenderId}/bids/{bidId}/alternatives"],
  ["POST", "api/v1/tenders/{tenderId}/bids/{bidId}/alternatives/{alternativeId}/evidence"],
  ["POST", "api/v1/tenders/{tenderId}/bids/{bidId}/alternatives/{alternativeId}/commands:submit"],
  ["POST", "api/v1/tenders/{tenderId}/bids/{bidId}/alternatives/{alternativeId}/commands:delete"],
  ["POST", "api/v1/tenders/{tenderId}/bids/{bidId}/alternatives/{alternativeId}/commands:request-committee-review"],
  ["POST", "api/v1/tenders/{tenderId}/bids/{bidId}/alternatives/{alternativeId}/committee-assessments"],
  ["POST", "api/v1/tenders/{tenderId}/bids/{bidId}/alternatives/{alternativeId}/commands:decide"],
  ["GET", "api/v1/tenders/{tenderId}/bids/{bidId}/alternatives/{alternativeId}/evidence/{fileVersionId}/content"],
];

test("Tender alternative route inventory and OpenAPI contain only the scoped API surface", () => {
  const inventory = readJson("../fixtures/api-route-inventory.fixture.json");
  const actual = inventory.routes
    .filter(({ uri }) => uri.includes("/alternatives"))
    .map(({ method, uri }) => [method, uri])
    .sort(([aMethod, aUri], [bMethod, bUri]) => aUri.localeCompare(bUri) || aMethod.localeCompare(bMethod));
  assert.deepEqual(actual, [...alternativeRoutes].sort(([aMethod, aUri], [bMethod, bUri]) => aUri.localeCompare(bUri) || aMethod.localeCompare(bMethod)));

  const phase = readFileSync(new URL("../openapi/phases/tender.yaml", import.meta.url), "utf8");
  const v1 = readFileSync(new URL("../openapi/v1.yaml", import.meta.url), "utf8");
  // tender.yaml is pinned, so the newer delete command is documented beside it in tender-boq-sheet.yaml.
  const boqSheet = readFileSync(new URL("../openapi/tender-boq-sheet.yaml", import.meta.url), "utf8");
  for (const [, uri] of alternativeRoutes) {
    const path = `/${uri}`;
    const source = uri.endsWith("/commands:delete") ? boqSheet : phase;
    assert.ok(source.includes(`${path}:`), `Tender contract declares ${path}`);
    assert.ok(v1.includes(path), `v1 index declares ${path}`);
  }
  assert.match(phase, /Content-Length:[\s\S]*Content-Disposition:[\s\S]*Cache-Control:[\s\S]*Pragma:[\s\S]*X-Content-Type-Options:/);
  assert.match(phase, /eligible_for_future_recommendation/);
  assert.doesNotMatch(phase, /\/alternatives[^\n]*(?:email|award)/i);
});

test("alternative GET fixtures validate the exact technical-only projection and scope examples", () => {
  const contract = readJson("../schemas/tender-alternative-options.schema.json");
  const fixtureSchema = readJson("../schemas/tender-alternative-options-fixture.schema.json");
  const fixture = readJson("../fixtures/tender-alternative-options.fixture.json");
  const ajv = new Ajv2020({ allErrors: true, strict: false });
  addFormats(ajv);
  ajv.addSchema(contract);
  const validate = ajv.compile(fixtureSchema);
  assert.equal(validate(fixture), true, JSON.stringify(validate.errors));

  assert.deepEqual(Object.keys(fixture.contractorView.data), ["tender_id", "package_version", "bid_id", "bid_version", "alternatives"]);
  assert.equal(fixture.contractorView.data.bid_id, fixture.scopeCases.contractorBidId);
  assert.deepEqual(fixture.contractorView.data.alternatives.map(({ alternative_id }) => alternative_id), [fixture.scopeCases.contractorAlternativeId]);
  assert.equal(fixture.evaluatorView.data.bid_id, fixture.scopeCases.evaluatorBidId);
  assert.notEqual(fixture.evaluatorView.data.bid_id, fixture.scopeCases.rivalBidId);

  const decisionSchema = { $ref: `${contract.$id}#/$defs/Decision` };
  const validateDecision = ajv.compile(decisionSchema);
  const admissible = fixture.contractorView.data.alternatives[0].decision;
  assert.equal(validateDecision(admissible), true, JSON.stringify(validateDecision.errors));
  assert.equal(validateDecision({ ...admissible, eligible_for_future_recommendation: false }), false);

  const serialized = JSON.stringify(fixture);
  assert.doesNotMatch(serialized, /"(?:financial_envelope_id|envelope_id|amount|ciphertext|storage_locator)"\s*:/i);
  assert.match(fixture.contractorView.data.alternatives[0].evidence[0].content_url, /\/evidence\/[0-9a-f-]+\/content$/i);
});

test("alternative commands and publication/evaluation settings keep defaults and exact fields", () => {
  const contract = readJson("../schemas/tender-alternative-options.schema.json");
  const tender = readJson("../schemas/tender-contracts.schema.json");
  const ajv = new Ajv2020({ allErrors: true, strict: false });
  addFormats(ajv);
  ajv.addSchema(contract);
  ajv.addSchema(tender);

  const body = (name) => ajv.compile({ $ref: `${contract.$id}#/$defs/${name}` });
  assert.equal(body("CreateCommand")({ title: "Option", rationale: "Technical basis", expected_package_version: 2, expected_bid_version: 3 }), true);
  assert.equal(body("CreateCommand")({ title: "Option", rationale: "Technical basis", expected_package_version: 2, expected_bid_version: 3, amount: 10 }), false);
  assert.equal(body("SubmitCommand")({ expected_alternative_version: 1 }), true);
  assert.equal(body("ReferralCommand")({ expected_alternative_version: 1, expected_configuration_version: 2 }), true);
  assert.equal(body("AssessmentCommand")({ expected_alternative_version: 1, decision: "non_compliant", reason: "Does not meet requirement" }), true);
  assert.equal(body("DecisionCommand")({ expected_alternative_version: 1, expected_configuration_version: 2, decision: "admissible", reason: "Threshold met" }), true);

  const publication = tender.$defs.ProposedTenderPackagePublicationCommand.properties.alternatives_allowed;
  assert.deepEqual(publication, { type: "boolean", default: false, description: "Omitted means technical alternative options are disabled." });
  assert.equal(tender.$defs.TenderEvaluationConfiguration.properties.alternative_minimum_assessments.default, null);
  assert.equal(tender.$defs.TenderEvaluationConfiguration.properties.alternative_decision_authority_account_id.default, null);
});

test("alternative migration names the long MySQL foreign key explicitly", () => {
  const migration = readFileSync(new URL("../../apps/api/database/migrations/2026_11_13_090000_create_tender_alternatives.php", import.meta.url), "utf8");
  const name = "tender_alt_evidence_uploader_fk";

  assert.ok(name.length <= 64, `${name} fits MySQL's identifier limit`);
  assert.match(migration, /\$table->foreign\('uploaded_by_customer_account_id',\s*'tender_alt_evidence_uploader_fk'\)/);
});

import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { fileURLToPath } from "node:url";

import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";

test("prequalification submission accepts six baseline evidence versions plus the optional bond version", () => {
  const directory = mkdtempSync(join(tmpdir(), "tender-evidence-schema-"));
  try {
    const output = join(directory, "tender.json");
    const cli = fileURLToPath(new URL("../node_modules/@redocly/cli/bin/cli.js", import.meta.url));
    const spec = fileURLToPath(new URL("../openapi/phases/tender.yaml", import.meta.url));
    const bundle = spawnSync(process.execPath, [cli, "bundle", spec, "--ext", "json", "--output", output], { encoding: "utf8" });
    assert.equal(bundle.status, 0, bundle.stderr || bundle.stdout);

    const api = JSON.parse(readFileSync(output, "utf8"));
    const ajv = new Ajv2020({ strict: false, allErrors: true });
    addFormats(ajv);
    const validator = ajv.compile({
      $schema: "https://json-schema.org/draft/2020-12/schema",
      components: { schemas: api.components.schemas },
      $ref: "#/components/schemas/PrequalificationSubmissionCommand",
    });
    const evidenceFileVersionIds = Array.from(
      { length: 7 },
      (_, index) => `00000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
    );
    const command = { expected_concurrency_version: 1, business_version: 2, evidence_file_version_ids: evidenceFileVersionIds };

    assert.equal(validator(command), true, JSON.stringify(validator.errors));
    assert.equal(validator({ ...command, evidence_file_version_ids: evidenceFileVersionIds.slice(0, 6) }), true);
    assert.equal(validator({ ...command, evidence_file_version_ids: evidenceFileVersionIds.slice(0, 5) }), false);
    assert.equal(validator({ ...command, evidence_file_version_ids: [] }), false);
    const { evidence_file_version_ids: _evidenceIds, ...missingEvidence } = command;
    assert.equal(validator(missingEvidence), false);
    assert.equal(validator({ ...command, evidence_file_version_ids: [...evidenceFileVersionIds, evidenceFileVersionIds[0]] }), false);
    assert.equal(validator({ ...command, evidence_file_version_ids: [...evidenceFileVersionIds, "00000000-0000-4000-8000-000000000021"] }), false);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("tender package publication binds tender-defined evidence kinds to owner-supplied MIME formats", () => {
  const api = JSON.parse(readFileSync(fileURLToPath(new URL("../schemas/tender-contracts.schema.json", import.meta.url)), "utf8"));
  const common = JSON.parse(readFileSync(fileURLToPath(new URL("../schemas/workflow-common.schema.json", import.meta.url)), "utf8"));
  const ajv = new Ajv2020({ strict: false, allErrors: true });
  addFormats(ajv);
  ajv.addSchema(common);
  ajv.addSchema(api);
  const validator = ajv.compile({ $ref: `${api.$id}#/$defs/ProposedTenderPackagePublicationCommand` });
  const requiredKinds = ["companyRegistration", "projectHistory", "employeeCount", "equipment", "financialStatements", "solvencyLetter"];
  const formats = Object.fromEntries(requiredKinds.map((kind) => [kind, ["application/pdf"]]));
  const expiry = Object.fromEntries(requiredKinds.map((kind) => [kind, false]));
  const command = {
    work_field_id: "00000000-0000-4000-8000-000000000009",
    scope: { kind: "full_project", section_refs: [] },
    boq_file_version_id: "00000000-0000-4000-8000-000000000001",
    specification_file_version_ids: ["00000000-0000-4000-8000-000000000002"],
    condition_file_version_ids: ["00000000-0000-4000-8000-000000000003"],
    penalty_rules_file_version_id: "00000000-0000-4000-8000-000000000004",
    alternatives_allowed: false,
    proposed_penalty_text: "Owner supplied text",
    bid_bond_required: false,
    prequalification: {
      initial_deadline: "2030-01-01T00:00:00Z",
      resubmission_deadline: "2030-01-02T00:00:00Z",
      resubmission_rule: "after_fail_until_deadline",
      clarification_deadline: null,
    },
    bid_deadline: "2030-01-03T00:00:00Z",
    opening_at: "2030-01-04T00:00:00Z",
    required_evidence_formats: formats,
    required_evidence_expiry: expiry,
  };

  assert.equal(validator(command), true, JSON.stringify(validator.errors));
  assert.equal(validator({ ...command, boq_file_version_id: null }), true);
  assert.equal(validator({ ...command, condition_file_version_ids: [] }), true);
  assert.equal(validator({ ...command, condition_file_version_ids: [...command.condition_file_version_ids, ...command.condition_file_version_ids] }), true);
  assert.equal(validator({ ...command, specification_file_version_ids: [...command.specification_file_version_ids, ...command.specification_file_version_ids] }), true);
  assert.equal(validator({ ...command, bid_bond_requirement_text: null }), true);
  const { resubmission_rule: _resubmissionRule, ...missingResubmissionRule } = command.prequalification;
  assert.equal(validator({ ...command, prequalification: missingResubmissionRule }), false);
  const sectionScope = { ...command, scope: { kind: "sections", section_refs: ["A-101"] } };
  assert.equal(validator(sectionScope), true);
  assert.equal(validator({ ...sectionScope, scope: { kind: "sections", section_refs: [] } }), false);
  assert.equal(validator({ ...sectionScope, scope: { kind: "sections", section_refs: ["A-101", "A-102"] } }), false);
  const { required_evidence_formats, ...missingFormats } = command;
  assert.equal(validator(missingFormats), false);
  const { required_evidence_expiry, ...missingExpiry } = command;
  assert.equal(validator(missingExpiry), false);
  assert.equal(validator({ ...command, required_evidence_expiry: { ...expiry, equipment: "yes" } }), false);
  assert.equal(validator({ ...command, required_evidence_expiry: { ...expiry, bidBond: false } }), false);
  assert.equal(validator({ ...command, required_evidence_formats: { ...formats, bidBond: ["application/pdf"] } }), false);
  assert.equal(validator({ ...command, required_evidence_formats: { ...formats, specialistCertification: ["application/pdf"] } }), false);
  assert.equal(validator({ ...command, required_evidence_formats: {} }), false);
  assert.equal(validator({ ...command, required_evidence_formats: { ...formats, equipment: [] } }), false);
  assert.equal(validator({ ...command, required_evidence_formats: { ...formats, equipment: ["not-a-mime-type"] } }), false);
  const overLimitFormats = Object.fromEntries(
    Array.from({ length: 21 }, (_, index) => [`ownerCategory${index + 1}`, ["application/pdf"]]),
  );
  assert.equal(validator({ ...command, required_evidence_formats: overLimitFormats }), false);

  const withBond = { ...command, bid_bond_required: true, bid_bond_requirement_text: "Owner supplied bond requirement", required_evidence_formats: { ...formats, bidBond: ["application/pdf"] }, required_evidence_expiry: { ...expiry, bidBond: true } };
  assert.equal(validator(withBond), true, JSON.stringify(validator.errors));
  assert.equal(validator({ ...withBond, bid_bond_requirement_text: null }), false);
  assert.equal(validator({ ...withBond, required_evidence_formats: formats }), false);
  assert.equal(validator({ ...withBond, required_evidence_expiry: expiry }), false);
  assert.equal(validator({ ...withBond, required_evidence_formats: { ...withBond.required_evidence_formats, specialistCertification: ["application/pdf"] } }), false);
});

test("Tender OpenAPI publication schema mirrors conditional evidence-format requirements", () => {
  const directory = mkdtempSync(join(tmpdir(), "tender-publication-schema-"));
  try {
    const output = join(directory, "tender.json");
    const cli = fileURLToPath(new URL("../node_modules/@redocly/cli/bin/cli.js", import.meta.url));
    const spec = fileURLToPath(new URL("../openapi/phases/tender.yaml", import.meta.url));
    const bundle = spawnSync(process.execPath, [cli, "bundle", spec, "--ext", "json", "--output", output], { encoding: "utf8" });
    assert.equal(bundle.status, 0, bundle.stderr || bundle.stdout);

    const api = JSON.parse(readFileSync(output, "utf8"));
    const ajv = new Ajv2020({ strict: false, allErrors: true });
    addFormats(ajv);
    const validator = ajv.compile({
      $schema: "https://json-schema.org/draft/2020-12/schema",
      components: { schemas: api.components.schemas },
      $ref: "#/components/schemas/ProposedTenderPackagePublicationCommand",
    });
    const kinds = ["companyRegistration", "projectHistory", "employeeCount", "equipment", "financialStatements", "solvencyLetter"];
    const formats = Object.fromEntries(kinds.map((kind) => [kind, ["application/pdf"]]));
    const expiry = Object.fromEntries(kinds.map((kind) => [kind, false]));
    const command = {
      work_field_id: "00000000-0000-4000-8000-000000000009",
      scope: { kind: "full_project", section_refs: [] },
      boq_file_version_id: "00000000-0000-4000-8000-000000000001",
      specification_file_version_ids: ["00000000-0000-4000-8000-000000000002"],
      condition_file_version_ids: ["00000000-0000-4000-8000-000000000003"],
      penalty_rules_file_version_id: "00000000-0000-4000-8000-000000000004",
      alternatives_allowed: false,
      proposed_penalty_text: "Owner supplied text",
      bid_bond_required: false,
      required_evidence_formats: formats,
      required_evidence_expiry: expiry,
      prequalification: {
        initial_deadline: "2030-01-01T00:00:00Z",
        resubmission_deadline: "2030-01-02T00:00:00Z",
        resubmission_rule: "after_fail_until_deadline",
        clarification_deadline: null,
      },
      bid_deadline: "2030-01-03T00:00:00Z",
      opening_at: "2030-01-04T00:00:00Z",
    };

    assert.equal(validator(command), true, JSON.stringify(validator.errors));
    assert.equal(validator({ ...command, condition_file_version_ids: [...command.condition_file_version_ids, ...command.condition_file_version_ids] }), true);
    assert.equal(validator({ ...command, specification_file_version_ids: [...command.specification_file_version_ids, ...command.specification_file_version_ids] }), true);
    const { resubmission_rule: _resubmissionRule, ...missingResubmissionRule } = command.prequalification;
    assert.equal(validator({ ...command, prequalification: missingResubmissionRule }), false);
    const sectionScope = { ...command, scope: { kind: "sections", section_refs: ["A-101"] } };
    assert.equal(validator(sectionScope), true);
    assert.equal(validator({ ...sectionScope, scope: { kind: "sections", section_refs: [] } }), false);
    assert.equal(validator({ ...sectionScope, scope: { kind: "sections", section_refs: ["A-101", "A-102"] } }), false);
    assert.equal(validator({ ...command, required_evidence_formats: { ...formats, bidBond: ["application/pdf"] } }), false);
    assert.equal(validator({ ...command, required_evidence_expiry: { ...expiry, bidBond: false } }), false);
    const withBond = { ...command, bid_bond_required: true, bid_bond_requirement_text: "Owner supplied bond requirement", required_evidence_formats: { ...formats, bidBond: ["application/pdf"] }, required_evidence_expiry: { ...expiry, bidBond: true } };
    assert.equal(validator(withBond), true, JSON.stringify(validator.errors));
    assert.equal(validator({ ...withBond, bid_bond_requirement_text: null }), false);
    assert.equal(validator({ ...withBond, required_evidence_formats: formats }), false);
    assert.equal(validator({ ...withBond, required_evidence_expiry: expiry }), false);
    assert.equal(validator({ ...command, required_evidence_formats: { ...formats, specialistCertification: ["application/pdf"] } }), false);
    assert.equal(validator({ ...withBond, required_evidence_formats: { ...withBond.required_evidence_formats, specialistCertification: ["application/pdf"] } }), false);
    const overLimitFormats = Object.fromEntries(
      Array.from({ length: 21 }, (_, index) => [`ownerCategory${index + 1}`, ["application/pdf"]]),
    );
    assert.equal(validator({ ...command, required_evidence_formats: overLimitFormats }), false);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("issued Tender addendum response documents its identity, company acknowledgement, and exact changed files", () => {
  const directory = mkdtempSync(join(tmpdir(), "tender-addendum-read-schema-"));
  try {
    const output = join(directory, "tender.json");
    const cli = fileURLToPath(new URL("../node_modules/@redocly/cli/bin/cli.js", import.meta.url));
    const spec = fileURLToPath(new URL("../openapi/phases/tender.yaml", import.meta.url));
    const bundle = spawnSync(process.execPath, [cli, "bundle", spec, "--ext", "json", "--output", output], { encoding: "utf8" });
    assert.equal(bundle.status, 0, bundle.stderr || bundle.stdout);

    const api = JSON.parse(readFileSync(output, "utf8"));
    const ajv = new Ajv2020({ strict: false, allErrors: true });
    addFormats(ajv);
    const validator = ajv.compile({
      $schema: "https://json-schema.org/draft/2020-12/schema",
      components: { schemas: api.components.schemas },
      $ref: "#/components/schemas/AddendumRead",
    });
    const addendum = {
      id: "00000000-0000-4000-8000-000000000101",
      number: 1,
      business_version: 1,
      issued_at: "2030-01-02T00:00:00Z",
      acknowledged: false,
      changed_file_version_ids: ["00000000-0000-4000-8000-000000000102"],
    };

    assert.equal(validator(addendum), true, JSON.stringify(validator.errors));
    const { id: _id, ...missingId } = addendum;
    assert.equal(validator(missingId), false);
    const { acknowledged: _acknowledged, ...missingAcknowledgement } = addendum;
    assert.equal(validator(missingAcknowledgement), false);
    assert.equal(validator({ ...addendum, storage_key: "private-object-key" }), false);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

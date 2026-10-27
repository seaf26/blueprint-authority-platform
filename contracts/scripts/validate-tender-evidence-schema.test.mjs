import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { fileURLToPath } from "node:url";

import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";

test("prequalification request accepts six baseline evidence versions and rejects missing or duplicate IDs", () => {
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
      { length: 6 },
      (_, index) => `00000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
    );
    const command = { expected_concurrency_version: 1, business_version: 2, evidence_file_version_ids: evidenceFileVersionIds };

    assert.equal(validator(command), true, JSON.stringify(validator.errors));
    assert.equal(validator({ ...command, evidence_file_version_ids: evidenceFileVersionIds.slice(0, 5) }), false);
    assert.equal(validator({ ...command, evidence_file_version_ids: [...evidenceFileVersionIds, evidenceFileVersionIds[0]] }), false);
    assert.equal(validator({ ...command, evidence_file_version_ids: [...evidenceFileVersionIds, "00000000-0000-4000-8000-000000000007", "00000000-0000-4000-8000-000000000008"] }), false);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("tender package publication binds owner-supplied MIME formats to required evidence kinds", () => {
  const api = JSON.parse(readFileSync(fileURLToPath(new URL("../schemas/tender-contracts.schema.json", import.meta.url)), "utf8"));
  const common = JSON.parse(readFileSync(fileURLToPath(new URL("../schemas/workflow-common.schema.json", import.meta.url)), "utf8"));
  const ajv = new Ajv2020({ strict: false, allErrors: true });
  addFormats(ajv);
  ajv.addSchema(common);
  ajv.addSchema(api);
  const validator = ajv.compile({ $ref: `${api.$id}#/$defs/ProposedTenderPackagePublicationCommand` });
  const requiredKinds = ["companyRegistration", "projectHistory", "employeeCount", "equipment", "financialStatements", "solvencyLetter"];
  const formats = Object.fromEntries(requiredKinds.map((kind) => [kind, ["application/pdf"]]));
  const command = {
    workFieldId: "00000000-0000-4000-8000-000000000009",
    scope: { kind: "full-project", sectionRefs: [] },
    boqFileVersionId: "00000000-0000-4000-8000-000000000001",
    specificationFileVersionIds: ["00000000-0000-4000-8000-000000000002"],
    conditionFileVersionIds: ["00000000-0000-4000-8000-000000000003"],
    proposedPenaltyText: "Owner supplied text",
    bidBondRequired: false,
    prequalification: { initialDeadline: "2030-01-01T00:00:00Z", resubmissionDeadline: "2030-01-02T00:00:00Z" },
    bidDeadline: "2030-01-03T00:00:00Z",
    openingAt: "2030-01-04T00:00:00Z",
    requiredEvidenceFormats: formats,
  };

  assert.equal(validator(command), true, JSON.stringify(validator.errors));
  const { requiredEvidenceFormats, ...missingFormats } = command;
  assert.equal(validator(missingFormats), false);
  assert.equal(validator({ ...command, requiredEvidenceFormats: { ...formats, bidBond: ["application/pdf"] } }), false);
  assert.equal(validator({ ...command, requiredEvidenceFormats: Object.fromEntries(requiredKinds.slice(1).map((kind) => [kind, ["application/pdf"]])) }), false);
  assert.equal(validator({ ...command, requiredEvidenceFormats: { ...formats, equipment: [] } }), false);
  assert.equal(validator({ ...command, requiredEvidenceFormats: { ...formats, equipment: ["not-a-mime-type"] } }), false);

  const withBond = { ...command, bidBondRequired: true, bidBondRequirementText: "Owner supplied bond requirement", requiredEvidenceFormats: { ...formats, bidBond: ["application/pdf"] } };
  assert.equal(validator(withBond), true, JSON.stringify(validator.errors));
  assert.equal(validator({ ...withBond, requiredEvidenceFormats: formats }), false);
  assert.equal(validator({ ...withBond, requiredEvidenceFormats: { ...withBond.requiredEvidenceFormats, unknownKind: ["application/pdf"] } }), false);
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
    const command = {
      work_field_id: "00000000-0000-4000-8000-000000000009",
      scope: { kind: "full_project", section_refs: [] },
      boq_file_version_id: "00000000-0000-4000-8000-000000000001",
      specification_file_version_ids: ["00000000-0000-4000-8000-000000000002"],
      condition_file_version_ids: ["00000000-0000-4000-8000-000000000003"],
      proposed_penalty_text: "Owner supplied text",
      bid_bond_required: false,
      required_evidence_formats: formats,
      prequalification: { initial_deadline: "2030-01-01T00:00:00Z", resubmission_deadline: "2030-01-02T00:00:00Z" },
      bid_deadline: "2030-01-03T00:00:00Z",
      opening_at: "2030-01-04T00:00:00Z",
    };

    assert.equal(validator(command), true, JSON.stringify(validator.errors));
    assert.equal(validator({ ...command, required_evidence_formats: { ...formats, bidBond: ["application/pdf"] } }), false);
    const withBond = { ...command, bid_bond_required: true, bid_bond_requirement_text: "Owner supplied bond requirement", required_evidence_formats: { ...formats, bidBond: ["application/pdf"] } };
    assert.equal(validator(withBond), true, JSON.stringify(validator.errors));
    assert.equal(validator({ ...withBond, required_evidence_formats: formats }), false);
    assert.equal(validator({ ...withBond, required_evidence_formats: { ...withBond.required_evidence_formats, unknownKind: ["application/pdf"] } }), false);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

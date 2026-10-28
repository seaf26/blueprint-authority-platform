import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { fileURLToPath } from "node:url";

import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";

const route = "/api/v1/tenders/{tenderId}/registrations/{registrationId}/commands:upload-prequalification-evidence";

function bundleTenderOpenApi() {
  const directory = mkdtempSync(join(tmpdir(), "tender-registration-upload-contract-"));
  const output = join(directory, "tender.json");
  const cli = fileURLToPath(new URL("../node_modules/@redocly/cli/bin/cli.js", import.meta.url));
  const spec = fileURLToPath(new URL("../openapi/phases/tender.yaml", import.meta.url));
  const bundle = spawnSync(process.execPath, [cli, "bundle", spec, "--ext", "json", "--output", output], { encoding: "utf8" });
  assert.equal(bundle.status, 0, bundle.stderr || bundle.stdout);
  return { api: JSON.parse(readFileSync(output, "utf8")), directory };
}

test("Tender registration evidence upload contract matches the scoped multipart endpoint and actual result/error envelopes", () => {
  const { api, directory } = bundleTenderOpenApi();
  try {
    const operation = api.paths[route]?.post;
    assert.ok(operation, `OpenAPI is missing POST ${route}`);
    assert.equal(operation.operationId, "uploadTenderRegistrationPrequalificationEvidence");
    const resolveParameter = (parameter) => parameter.$ref
      ? api.components.parameters[parameter.$ref.split("/").at(-1)]
      : parameter;
    const parameters = operation.parameters.map(resolveParameter);
    assert.deepEqual(parameters.filter((item) => item.in === "path").map((item) => item.name), ["tenderId", "registrationId"]);
    const idempotencyParameter = parameters.find((item) => item.in === "header" && item.name === "Idempotency-Key");
    assert.equal(idempotencyParameter?.required, true);
    assert.equal(idempotencyParameter?.schema.pattern, "^[A-Za-z0-9._:-]{3,128}$");
    assert.match(operation.description, /contractor-contracts-manager/i);
    assert.match(operation.description, /company/i);
    assert.match(operation.description, /scoped to this exact project and Tender/i);
    assert.match(operation.description, /Owner-configured MIME/i);

    const requestSchemaRef = operation.requestBody.content["multipart/form-data"].schema.$ref;
    const body = api.components.schemas[requestSchemaRef.split("/").at(-1)];
    assert.deepEqual(body.required, ["evidence_kind", "file"]);
    assert.deepEqual(Object.keys(body.properties).sort(), ["evidence_kind", "expires_at", "file"]);
    assert.equal(body.properties.file.format, "binary");
    assert.equal(body.properties.expires_at.format, "date");
    assert.equal(body.additionalProperties, false);
    assert.equal(body.properties.evidence_kind.minLength, 1);

    assert.deepEqual(Object.keys(operation.responses).sort(), ["200", "201", "400", "401", "403", "404", "409", "422", "503"]);
    assert.equal(operation.responses["401"].content["application/json"].schema.$ref, "#/components/schemas/LaravelAuthenticationError");
    assert.equal(operation.responses["422"].content["application/json"].schema.oneOf.length, 2);
    const resolveResponse = (response) => response.$ref
      ? api.components.responses[response.$ref.split("/").at(-1)]
      : response;
    const successRef = resolveResponse(operation.responses["201"]).content["application/json"].schema.$ref;
    assert.equal(resolveResponse(operation.responses["200"]).content["application/json"].schema.$ref, successRef);

    const contracts = JSON.parse(readFileSync(fileURLToPath(new URL("../schemas/tender-contracts.schema.json", import.meta.url)), "utf8"));
    const common = JSON.parse(readFileSync(fileURLToPath(new URL("../schemas/workflow-common.schema.json", import.meta.url)), "utf8"));
    const ajv = new Ajv2020({ strict: false, allErrors: true });
    addFormats(ajv);
    ajv.addSchema(common);
    ajv.addSchema(contracts);
    const validateCommand = ajv.compile({ $ref: `${contracts.$id}#/$defs/TenderRegistrationEvidenceUploadCommand` });
    const command = { evidence_kind: "companyRegistration", expires_at: "2030-12-31", file: "cGRm" };
    assert.equal(validateCommand(command), true, JSON.stringify(validateCommand.errors));
    assert.equal(validateCommand({ ...command, expires_at: "31-12-2030" }), false);
    assert.equal(validateCommand({ ...command, storage_locator: "private/path" }), false);
    assert.ok(contracts.$defs.TenderRegistrationEvidenceUploadEnvelope, "JSON Schema must expose the upload result envelope");
    const validateResult = ajv.compile({ $ref: `${contracts.$id}#/$defs/TenderRegistrationEvidenceUploadEnvelope` });
    const response = {
      data: {
        file_version_id: "00000000-0000-4000-8000-000000000001",
        filename: "registration.pdf",
        media_type: "application/pdf",
        uploader_actor_id: "00000000-0000-4000-8000-000000000002",
        project_id: "00000000-0000-4000-8000-000000000003",
        server_recorded_at: "2030-01-01T12:00:00Z",
        evidence_kind: "companyRegistration",
        expires_at: "2030-12-31",
        scope_tender_id: "00000000-0000-4000-8000-000000000004",
        registration_id: "00000000-0000-4000-8000-000000000005",
      },
      meta: { correlation_id: "00000000-0000-4000-8000-000000000006", data_as_of: "2030-01-01T12:00:00Z" },
    };
    assert.equal(validateResult(response), true, JSON.stringify(validateResult.errors));
    assert.equal(validateResult({ ...response, data: { ...response.data, storage_locator: "private/path" } }), false);

    assert.ok(contracts.$defs.TenderEvidenceUploadErrorEnvelope, "JSON Schema must expose the upload error envelope");
    const validateError = ajv.compile({ $ref: `${contracts.$id}#/$defs/TenderEvidenceUploadErrorEnvelope` });
    for (const code of ["INVALID_REQUEST", "UNAUTHENTICATED", "FORBIDDEN", "REGISTRATION_NOT_FOUND", "IDEMPOTENCY_CONFLICT", "EVIDENCE_CATEGORY_NOT_REQUIRED", "EVIDENCE_FORMAT_NOT_ALLOWED", "SOURCE_UNAVAILABLE"]) {
      assert.equal(validateError({ error: { code, message: "Current API error", retryable: code === "IDEMPOTENCY_CONFLICT" }, meta: response.meta }), true, code);
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

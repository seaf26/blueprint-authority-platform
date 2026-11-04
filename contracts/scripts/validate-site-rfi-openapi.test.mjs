import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import test from "node:test";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const contractRoot = fileURLToPath(new URL("..", import.meta.url));
const redocly = join(contractRoot, "node_modules", "@redocly", "cli", "bin", "cli.js");

function bundle(file) {
  const directory = mkdtempSync(join(tmpdir(), "site-rfi-openapi-"));
  const output = join(directory, "openapi.json");
  try {
    execFileSync(process.execPath, [redocly, "bundle", file, "--dereferenced", "--output", output, "--ext", "json"], {
      cwd: contractRoot,
      stdio: "pipe",
    });
    return JSON.parse(readFileSync(output, "utf8"));
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

const phase = bundle("openapi/phases/site.yaml");
const aggregate = bundle("openapi/v1.yaml");
const operation = (document, path, method) => document.paths?.[path]?.[method];

test("Site RFI submission contract matches its supported wire fields and headers", () => {
  for (const document of [phase, aggregate]) {
    const path = document === phase ? "/site/rfis" : "/api/v1/site/rfis";
    const post = operation(document, path, "post");
    assert.equal(post.operationId, "submitSiteRfi");
    assert.deepEqual(post.parameters.map(({ name, in: location }) => [name, location]), [
      ["Idempotency-Key", "header"], ["If-Match", "header"],
    ]);
    assert.equal(post.parameters.find(({ name }) => name === "If-Match").schema.pattern, '^"1"$');
    const schema = post.requestBody.content["application/json"].schema;
    assert.deepEqual(schema.required, ["target", "contractId", "subject", "question", "drawingRefs", "attachmentFileVersionIds"]);
    assert.equal(schema.properties.target.allOf[1].properties.recordType.const, "site-rfi");
    assert.equal(schema.properties.target.allOf[1].properties.businessVersion.const, 1);
    assert.equal(schema.properties.subject.maxLength, 255);
    assert.equal(schema.properties.question.maxLength, 10000);
    assert.equal(schema.properties.drawingRefs.minItems, 1);
    assert.deepEqual(post.responses["201"].content["application/json"].schema.properties.data.properties.state, { const: "submitted" });
    assert.ok(post.responses["200"] && post.responses["400"] && post.responses["403"] && post.responses["404"] && post.responses["409"]);
  }
});

test("Site RFI detail requires both scope selectors and exposes only safe evidence references", () => {
  for (const document of [phase, aggregate]) {
    const path = document === phase ? "/site/rfis/{rfiId}" : "/api/v1/site/rfis/{rfiId}";
    const get = operation(document, path, "get");
    assert.equal(get.operationId, "readScopedSiteRfi");
    assert.deepEqual(get.parameters.map(({ name, in: location, required }) => [name, location, required]), [
      ["rfiId", "path", true], ["projectId", "query", true], ["contractId", "query", true],
    ]);
    const data = get.responses["200"].content["application/json"].schema.properties.data;
    assert.deepEqual(data.required, ["ref", "scope", "subject", "question", "drawingRefs", "attachmentRefs", "state", "answer"]);
    const attachment = data.properties.attachmentRefs.items;
    assert.deepEqual(attachment.required, ["fileVersionId", "filename"]);
    assert.deepEqual(Object.keys(attachment.properties).sort(), ["fileVersionId", "filename"]);
    const answer = data.properties.answer.anyOf[1];
    assert.ok(answer.required.includes("requiresReinspection"));
    assert.deepEqual(answer.properties.requiresReinspection, { type: "boolean" });
    assert.ok(get.responses["404"]);
  }
});

test("Site RFI question attachment contract is one idempotent multipart file upload", () => {
  for (const document of [phase, aggregate]) {
    const path = document === phase
      ? "/contracts/{contractId}/site/rfis/{rfiId}/question-attachments"
      : "/api/v1/contracts/{contractId}/site/rfis/{rfiId}/question-attachments";
    const post = operation(document, path, "post");
    assert.equal(post.operationId, "uploadSiteRfiQuestionAttachment");
    assert.deepEqual(post.parameters.map(({ name, in: location }) => [name, location]), [
      ["contractId", "path"], ["rfiId", "path"], ["Idempotency-Key", "header"],
    ]);
    const upload = post.requestBody.content["multipart/form-data"].schema;
    assert.deepEqual(upload.required, ["file"]);
    assert.equal(upload.properties.file.format, "binary");
    assert.ok(post.responses["201"] && post.responses["200"] && post.responses["404"] && post.responses["409"] && post.responses["422"]);
    assert.deepEqual(post.responses["201"].content["application/json"].schema.properties.data.required, ["file_version_id"]);
  }
});

test("Site RFI answers require an explicit reinspection choice and expose the exact follow-up status", () => {
  for (const document of [phase, aggregate]) {
    const answerPath = document === phase ? "/site/rfis/{rfiId}/commands:answer" : "/api/v1/site/rfis/{rfiId}/commands:answer";
    const answer = operation(document, answerPath, "post");
    const command = answer.requestBody.content["application/json"].schema;
    assert.ok(command.required.includes("requiresReinspection"));
    assert.deepEqual(command.properties.requiresReinspection, { type: "boolean" });

    const historyPath = document === phase ? "/contracts/{contractId}/site/rfi-history" : "/api/v1/contracts/{contractId}/site/rfi-history";
    const history = operation(document, historyPath, "get").responses["200"].content["application/json"].schema;
    const answerShape = history.properties.data.properties.items.items.properties.answer.anyOf[1];
    assert.ok(answerShape.required.includes("answerRef"));
    assert.ok(answerShape.required.includes("requiresReinspection"));
    assert.ok(answerShape.required.includes("reinspectionStatus"));
    assert.ok(answerShape.required.includes("followUpInspectionRef"));

    const followUpPath = document === phase
      ? "/contracts/{contractId}/site/rfi-answers/{answerId}/commands:submit-reinspection"
      : "/api/v1/contracts/{contractId}/site/rfi-answers/{answerId}/commands:submit-reinspection";
    const followUp = operation(document, followUpPath, "post");
    assert.equal(followUp.operationId, "submitSiteRfiReinspection");
    assert.deepEqual(followUp.parameters.map(({ name, in: location }) => [name, location]), [
      ["contractId", "path"], ["answerId", "path"], ["Idempotency-Key", "header"], ["If-Match", "header"],
    ]);
    assert.match(JSON.stringify(followUp.requestBody.content["application/json"].schema), /rfiAnswerRef/);
  }
});

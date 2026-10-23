import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";

const root = fileURLToPath(new URL("..", import.meta.url));
const schemaId = "https://blueprint-authority.local/contracts/phase-integration-fixture/v1";
const fixturePath = join(root, "fixtures", "phase-integration.fixture.json");
const schemaDirectory = join(root, "schemas");
const redocly = join(root, "node_modules", "@redocly", "cli", "bin", "cli.js");
const openApiFiles = ["openapi/v1.yaml", "openapi/phases/design.yaml", "openapi/phases/tender.yaml", "openapi/phases/contracts-phase.yaml", "openapi/phases/site.yaml", "openapi/phases/payments-closeout.yaml"];

const json = (path) => JSON.parse(readFileSync(path, "utf8"));
const ref = (item) => `${item?.recordType}:${item?.recordId}:${item?.businessVersion}`;
const evidenceEqual = (left, right) => ["fileVersionId", "fileId", "objectVersionId", "checksumSha256"].every((key) => left?.[key] === right?.[key]) && ref(left?.owningBusinessVersion) === ref(right?.owningBusinessVersion) && left?.scope?.projectId === right?.scope?.projectId && left?.scope?.contractId === right?.scope?.contractId;

function schemaValidator() {
  const schemas = readdirSync(schemaDirectory).filter((name) => name.endsWith(".json")).sort().map((name) => json(join(schemaDirectory, name)));
  const ids = schemas.map((schema) => schema.$id).filter(Boolean);
  if (new Set(ids).size !== ids.length) throw new Error("duplicate schema IDs discovered by flat schema scan");
  const ajv = new Ajv2020({ allErrors: true, strict: true });
  addFormats(ajv);
  for (const schema of schemas) ajv.addSchema(schema);
  return ajv.getSchema(schemaId);
}

let aggregateOpenApiErrors;
function aggregateOpenApi() {
  if (aggregateOpenApiErrors) return aggregateOpenApiErrors;
  const ids = new Set(); const errors = [];
  const directory = mkdtempSync(join(tmpdir(), "blueprint-phase-openapi-"));
  try {
    for (const file of openApiFiles) {
      const output = join(directory, `${file.replaceAll("/", "-")}.json`);
      try { execFileSync(process.execPath, [redocly, "bundle", file, "--dereferenced", "--output", output, "--ext", "json"], { cwd: root, stdio: "pipe" }); }
      catch { errors.push(`integration/openapi: cannot bundle ${file}`); continue; }
      const document = json(output);
      for (const [path, item] of Object.entries(document.paths || {})) for (const operation of Object.values(item)) {
        if (!operation?.operationId) continue;
        if (ids.has(operation.operationId)) errors.push(`integration/openapi: duplicate operationId ${operation.operationId}`);
        ids.add(operation.operationId);
      }
    }
  } finally { rmSync(directory, { recursive: true, force: true }); }
  aggregateOpenApiErrors = errors; return errors;
}

function semanticErrors(f) {
  const errors = [];
  const fail = (message, condition) => { if (!condition) errors.push(`integration/${message}`); };
  const companyIds = Object.values(f.companies).map((company) => company.id);
  fail("company: owner/consultant/contractor must be distinct", new Set(companyIds).size === 3);
  fail("authority: named active Design grant/appointment required", f.authority.grants.design.status === "active" && f.authority.grants.design.companyId === f.companies.consultant.id && f.authority.appointments.design.companyId === f.companies.consultant.id && f.authority.appointments.design.effective);
  fail("authority: named active Site grant/execution appointment required", f.authority.grants.site.status === "active" && f.authority.appointments.execution.companyId === f.companies.consultant.id && f.authority.appointments.execution.effective);
  fail("authority: SoD denial beats grants", f.authority.sodDenied === true);
  const expectedDisciplines = ["Architectural", "Structural", "Mechanical", "Electrical", "Plumbing"];
  fail("design: exact five discipline freezes required before tender", f.design.freezes.length === 5 && expectedDisciplines.every((discipline) => f.design.freezes.filter((freeze) => freeze.discipline === discipline).length === 1));
  fail("tender: project must match shared lineage", f.tender.projectId === f.projectId);
  fail("tender: exact frozen Design sources required", f.tender.freezeRefs.length === f.design.freezes.length && f.tender.freezeRefs.every((source) => f.design.freezes.some((freeze) => ref(freeze.ref) === ref(source))));
  fail("contracts: exact accepted LOA and project/company binding required", f.contract.projectId === f.projectId && f.contract.contractorCompanyId === f.companies.contractor.id && ref(f.contract.acceptedLoaRef) === ref(f.tender.loaRef) && f.contract.sameVersionSigned === true);
  fail("tender: exact original acceptance evidence and supplied Penalties mapping required", f.tender.acceptanceEvidence.scope.projectId === f.projectId && ref(f.tender.acceptanceEvidence.owningBusinessVersion) === ref(f.tender.packageRef) && f.tender.acceptanceEvidence.checksumSha256 === "b5ca6a19b88be49c620ef0639a5e2e643778e5eaffe9d979c0af8891c1688c85" && f.tender.penaltyRulesMapping.issuedFileVersionId === f.tender.acceptanceEvidence.fileVersionId && f.tender.penaltyRulesMapping.rulesVersionRef.length > 0);
  fail("site: project/contract and exact three-party handover required", f.site.projectId === f.projectId && f.site.contractId === f.contract.ref.recordId && ref(f.site.handover.contractRef) === ref(f.contract.ref) && new Set(f.site.handover.signers).size === 3 && ["owner", "consultant", "contractor"].every((role) => f.site.handover.signers.includes(role)));
  fail("site: programme pending permits valid G3", f.site.programme.state === "pending" && f.site.fieldRevision.eligible && f.design.freezes.some((freeze) => ref(freeze.ref) === ref(f.site.fieldRevision.sourceRef)));
  const [a, b, c, d] = f.site.inspections;
  fail("site: A/B operative inspection decisions and exact quantities required", a?.grade === "A" && a.operative && a.acceptedQuantity === 10 && b?.grade === "B" && b.operative && b.acceptedQuantity === 12 && b.warnings?.length > 0);
  fail("site: C must not create automatic NCR", c?.grade === "C" && c.ncrRef === null);
  fail("site: D must have linked NCR", d?.grade === "D" && !!d.ncrRef?.recordId);
  fail("payments: exact Site consumer/project/contract and original evidence required", f.payments.projectId === f.projectId && f.payments.contractId === f.contract.ref.recordId && evidenceEqual(f.payments.siteEvidence, f.internalEventV2.evidenceRefs?.[0]));
  fail("payments: Site quantities and IPC/QS/RE/Owner sequence required", JSON.stringify(f.payments.quantities) === JSON.stringify([10, 12, 3]) && f.payments.ipc.qsCertified && f.payments.ipc.reCertified && f.payments.ipc.ownerApproved);
  fail("payments: RE starts the payment clock and completed retry retains identity", f.payments.reCertification.clockOrigin === "re-certification" && f.payments.reCertification.retry.commandId === "re-001" && f.payments.reCertification.retry.eventId === "event-re-001");
  fail("payments: verified partial/full installments only", f.payments.installments.length === 2 && f.payments.installments.every((item) => item.bankVerified) && f.payments.installments.map((item) => item.status).join(",") === "partial,full");
  fail("payments: disputed penalty is nonblocking for undisputed payment", f.payments.penalty.state === "disputed" && f.payments.penalty.disputedBlocksUndisputed === false);
  fail("payments: subscriptions and consultant financial ledgers remain separate", f.payments.ledgers.subscriptions !== f.payments.ledgers.consultant);
  fail("payments: agreed final account remains incomplete while balance is due", f.payments.finalAccount.agreed && f.payments.finalAccount.balanceDue && f.payments.finalAccount.state === "not-complete");
  const publicText = JSON.stringify(f.publicProjection);
  fail("transport: public projection cannot disclose internal v2 pins", !publicText.includes("objectVersionId") && !publicText.includes("checksumSha256") && !publicText.includes("objectKey") && !publicText.includes("bucket") && !publicText.includes("token") && !Object.hasOwn(f.publicProjection, "eventV2"));
  const operationIds = Object.values(f.openApi.operationIds);
  fail("openapi: fixture operation ids must be complete and unique", operationIds.length === 6 && new Set(operationIds).size === operationIds.length);
  return errors;
}

export function validatePhaseIntegration({ overrideFixture = {} } = {}) {
  const fixture = { ...json(fixturePath), ...overrideFixture };
  try { const validate = schemaValidator(); if (!validate) return ["integration/schema: fixture schema is missing"]; if (!validate(fixture)) return validate.errors.map((error) => `integration/schema${error.instancePath || "/"}: ${error.message}`); }
  catch (error) { return [`integration/schema: ${error.message}`]; }
  return [...aggregateOpenApi(), ...semanticErrors(fixture)];
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const errors = validatePhaseIntegration();
  if (errors.length) { console.error(`Phase integration validation failed:\n- ${errors.join("\n- ")}`); process.exitCode = 1; }
  else console.log("Phase integration validation passed: joined all-five lineage and public/internal transport boundary are coherent.");
}

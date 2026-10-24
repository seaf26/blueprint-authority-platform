import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";

const root = fileURLToPath(new URL("..", import.meta.url));
const fixturePath = join(root, "fixtures", "controlled-evidence.fixture.json");
const schemaPath = join(root, "schemas");
const fixtureSchemaId = "https://blueprint-authority.local/contracts/controlled-evidence-fixture/v1";
const json = (path) => JSON.parse(readFileSync(path, "utf8"));
const same = (left, right) => JSON.stringify(left) === JSON.stringify(right);
const refKey = (ref) => `${ref.recordType}:${ref.recordId}:${ref.businessVersion}`;
const duplicateValues = (values) => values.filter((value, index) => values.indexOf(value) !== index);

function compileFixtureSchema() {
  const ajv = new Ajv2020({ allErrors: true, strict: true });
  addFormats(ajv);
  const schemas = readdirSync(schemaPath).filter((name) => name.endsWith(".json")).sort().map((name) => json(join(schemaPath, name)));
  for (const schema of schemas) ajv.addSchema(schema);
  return ajv.getSchema(fixtureSchemaId);
}

function denied(code = "forbidden") {
  return { outcome: "denied", code };
}

function knownVersion(fixture, evidence) {
  return fixture.fileVersions.find((version) => same(version.evidenceRef, evidence));
}

function exactRecord(fixture, ref) {
  return fixture.businessRecords.find((record) => same(record.ref, ref));
}

// Public selectors contain no authority facts. This derives a safe DTO from the separate trusted fact set.
export function evaluatePrivateAccess(fixture, scenario) {
  const request = scenario?.request;
  const facts = fixture.trustedFactSets.find((item) => item.id === scenario?.trustedFactSetId);
  const asset = fixture.assets.find((item) => item.id === request?.assetId);
  if (!request || !facts || !asset || asset.sourceEvidenceRef.fileId !== request.applicationFileId) return denied("not-found");
  const source = knownVersion(fixture, asset.sourceEvidenceRef);
  const record = exactRecord(fixture, facts.recordRef);
  if (!source || !record || asset.kind !== "source") return denied("not-found");
  if (facts.session.status !== "active" || facts.grant.status !== "active" || !facts.grant.tupleComplete || facts.grant.platformOnly || !facts.fresh || !facts.actions.includes(request.action) || !facts.allowedFileVersionIds.includes(source.evidenceRef.fileVersionId) || record.sealed) return denied();
  if (facts.issuedManifestId) {
    const manifest = fixture.issuedManifests.find((item) => item.id === facts.issuedManifestId);
    if (!manifest || !same(manifest.recordRef, record.ref) || !manifest.members.some((member) => same(member, source.evidenceRef))) return denied();
  } else if (!same(source.evidenceRef.owningBusinessVersion, record.ref)) return denied();
  if (request.action !== "view") return { outcome: "allowed", code: "available", assetId: asset.id, fileVersionId: source.evidenceRef.fileVersionId, requestedView: "source" };
  const ready = fixture.conversions.find((conversion) => conversion.status === "ready" && same(conversion.sourceEvidenceRef, source.evidenceRef));
  if (ready) {
    const derivative = fixture.assets.find((item) => item.id === ready.resultAssetId && item.kind === "derivative" && same(item.sourceEvidenceRef, source.evidenceRef));
    if (derivative) return { outcome: "allowed", code: "available", assetId: derivative.id, fileVersionId: source.evidenceRef.fileVersionId, requestedView: "viewer" };
  }
  const pdf = fixture.assets.find((item) => item.kind === "pdf-preview" && same(item.sourceEvidenceRef, source.evidenceRef));
  if (pdf) return { outcome: "allowed", code: "pdf-fallback", assetId: pdf.id, fileVersionId: source.evidenceRef.fileVersionId, requestedView: "viewer" };
  return { outcome: "allowed", code: "unavailable", assetId: asset.id, fileVersionId: source.evidenceRef.fileVersionId, requestedView: "viewer" };
}

// The public DTO intentionally excludes this internal obligation. No recipient or provider protocol is selected.
export function derivePrivateAccessEffect(fixture, scenario) {
  return { decision: evaluatePrivateAccess(fixture, scenario), auditRequired: true, outboxRequired: false };
}

function semanticErrors(fixture) {
  const errors = [];
  const require = (condition, message) => { if (!condition) errors.push(message); };
  for (const criterion of ["BA-C07 AC1-6", "BA-D19 AC1-5", "BA-M14 AC1-5", "BA-M04 AC3"]) require(fixture.provenance.sourceCriteria.includes(criterion), `provenance: missing ${criterion}`);
  require(fixture.provenance.decisions.includes("DEC-25"), "provenance: missing DEC-25");

  for (const [label, records, key] of [["fileVersions", fixture.fileVersions, "id"], ["assets", fixture.assets, "id"], ["conversions", fixture.conversions, "id"], ["issuedManifests", fixture.issuedManifests, "id"], ["trustedFactSets", fixture.trustedFactSets, "id"], ["accessScenarios", fixture.accessScenarios, "id"]]) {
    for (const value of duplicateValues(records.map((item) => item[key]))) errors.push(`${label}: duplicate ${key} ${value}`);
  }
  const evidenceByFileVersionId = new Map();
  for (const version of fixture.fileVersions) {
    const evidence = version.evidenceRef;
    const prior = evidenceByFileVersionId.get(evidence.fileVersionId);
    if (prior && !same(prior, evidence)) errors.push(`fileVersions/${evidence.fileVersionId}: immutable FileVersion has incompatible pins`);
    evidenceByFileVersionId.set(evidence.fileVersionId, evidence);
    const owner = exactRecord(fixture, evidence.owningBusinessVersion);
    if (!owner || !same(owner.scope, evidence.scope)) errors.push(`fileVersions/${evidence.fileVersionId}: owner record or scope is unknown`);
    if (version.lifecycle === "replacement") {
      const replaced = fixture.fileVersions.find((item) => item.evidenceRef.fileVersionId === version.replacesFileVersionId);
      if (!replaced || replaced.evidenceRef.fileId !== evidence.fileId || replaced.evidenceRef.fileVersionId === evidence.fileVersionId) errors.push(`fileVersions/${evidence.fileVersionId}: replacement lineage is invalid`);
    }
  }
  for (const kind of ["transmittal", "tender-package", "bid", "inspection-request", "ipc"]) require(fixture.issuedManifests.some((manifest) => manifest.kind === kind), `issuedManifests: missing ${kind} example`);
  for (const manifest of fixture.issuedManifests) {
    const record = exactRecord(fixture, manifest.recordRef);
    if (!record || !same(record.scope, manifest.members[0]?.scope)) errors.push(`issuedManifests/${manifest.id}: record or scope is invalid`);
    for (const member of manifest.members) if (!knownVersion(fixture, member)) errors.push(`issuedManifests/${manifest.id}: member does not preserve immutable FileVersion pins`);
  }
  for (const asset of fixture.assets) if (!knownVersion(fixture, asset.sourceEvidenceRef)) errors.push(`assets/${asset.id}: source pin does not preserve immutable FileVersion pins`);
  const readyBySource = new Map();
  for (const conversion of fixture.conversions) {
    if (!knownVersion(fixture, conversion.sourceEvidenceRef)) errors.push(`conversions/${conversion.id}: source pin does not preserve immutable FileVersion pins`);
    if (conversion.status === "ready") {
      const asset = fixture.assets.find((item) => item.id === conversion.resultAssetId);
      if (!asset || asset.kind !== "derivative" || !same(asset.sourceEvidenceRef, conversion.sourceEvidenceRef)) errors.push(`conversions/${conversion.id}: ready derivative does not match exact source`);
      const sourceId = conversion.sourceEvidenceRef.fileVersionId;
      if (readyBySource.has(sourceId)) errors.push(`conversions/${conversion.id}: repeated ready result for one source`);
      readyBySource.set(sourceId, conversion.id);
    }
  }
  for (const facts of fixture.trustedFactSets) {
    if (!exactRecord(fixture, facts.recordRef)) errors.push(`trustedFactSets/${facts.id}: linked record is unknown`);
    for (const id of facts.allowedFileVersionIds) if (!evidenceByFileVersionId.has(id)) errors.push(`trustedFactSets/${facts.id}: unknown allowed FileVersion`);
    if (facts.issuedManifestId) {
      const manifest = fixture.issuedManifests.find((item) => item.id === facts.issuedManifestId);
      if (!manifest || !same(manifest.recordRef, facts.recordRef)) errors.push(`trustedFactSets/${facts.id}: issued record authority is invalid`);
    }
  }
  for (const scenario of fixture.accessScenarios) {
    const effect = derivePrivateAccessEffect(fixture, scenario);
    if (!same(effect.decision, scenario.expectedResponse)) errors.push(`accessScenarios/${scenario.id}: expected response does not match trusted current facts`);
    if (!effect.auditRequired || effect.outboxRequired) errors.push(`accessScenarios/${scenario.id}: access obligation drifted`);
  }
  for (const item of fixture.shopSubmissionCases) {
    const expected = item.designState === "unapproved" ? (item.confirmed ? "submitted-for-review" : "denied") : "submitted-for-review";
    if (item.outcome !== expected || item.fieldUseEligible || item.warningLogged !== (item.designState === "unapproved" && item.confirmed)) errors.push(`shopSubmissionCases/${item.id}: review warning or field-use state is invalid`);
  }
  return errors;
}

export function validateControlledEvidence({ overrideFixture } = {}) {
  const fixture = overrideFixture ?? json(fixturePath);
  try {
    const validate = compileFixtureSchema();
    if (!validate) return [`Missing schema ${fixtureSchemaId}`];
    if (!validate(fixture)) return validate.errors.map((error) => `fixture${error.instancePath || "/"}: ${error.message}`);
  } catch (error) {
    return [`Schema compilation failed: ${error.message}`];
  }
  return semanticErrors(fixture);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const errors = validateControlledEvidence();
  if (errors.length) { console.error(errors.join("\n")); process.exitCode = 1; }
  else console.log("Controlled Evidence synthetic contract valid");
}

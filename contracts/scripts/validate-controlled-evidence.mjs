import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";

import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";

import { deriveReadAuthentication, deriveAuthenticationState } from "./validate-session-protected-admin.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const fixturePath = join(root, "fixtures", "controlled-evidence.fixture.json");
const schemasPath = join(root, "schemas");
const fixtureSchemaId = "https://blueprint-authority.local/contracts/controlled-evidence-fixture/v1";
const requestSchemaId = "https://blueprint-authority.local/contracts/controlled-evidence/v1#/$defs/PublicRequest";
const sourceAuth = JSON.parse(readFileSync(join(root, "fixtures", "session-protected-admin.fixture.json"), "utf8"));
const sourceIdentity = JSON.parse(readFileSync(join(root, "fixtures", "identity-project-access.fixture.json"), "utf8"));
const json = (path) => JSON.parse(readFileSync(path, "utf8"));
const same = isDeepStrictEqual;
const byId = (items, id) => {
  if (!Array.isArray(items) || typeof id !== "string") return undefined;
  const matches = items.filter((item) => item?.id === id);
  return matches.length === 1 ? matches[0] : undefined;
};
const duplicateValues = (values) => values.filter((value, index) => values.indexOf(value) !== index);
const when = (time) => Date.parse(time);
const activeAt = (item, now) => Number.isFinite(when(item?.effectiveFrom)) && Number.isFinite(when(item?.effectiveUntil)) &&
  when(item.effectiveFrom) < now && now < when(item.effectiveUntil);
const denied = (code = "forbidden") => ({ outcome: "denied", code });

function validator() {
  const ajv = new Ajv2020({ allErrors: true, strict: true });
  addFormats(ajv);
  for (const name of readdirSync(schemasPath).filter((name) => name.endsWith(".json")).sort()) ajv.addSchema(json(join(schemasPath, name)));
  return ajv;
}
const ajv = validator();
const validRequest = ajv.getSchema(requestSchemaId);
const validScopeGrant = ajv.getSchema("https://blueprint-authority.local/contracts/scope-grant/v2");

function authSources(fixture) {
  const auth = structuredClone(sourceAuth);
  const identity = structuredClone(sourceIdentity);
  const template = byId(sourceAuth.authenticationEvidence, "AUTH-CONSULTANT-A");
  for (const extension of fixture.authExtensions ?? []) {
    if (!byId(identity.customerUsers, extension.actorId) ||
      auth.identityMappings.some((mapping) => mapping.principalId === extension.actorId)) continue;
    auth.identityMappings.push({
      principalId: extension.actorId, accountId: extension.accountId, readSnapshotId: extension.snapshotId,
      publicCompanyId: extension.companyId, authorityCompanyId: extension.authorityCompanyId,
      version: 1, readScenarioId: "CE-SYNTHETIC-ACTOR", authorityHumanId: extension.humanId,
    });
    auth.companyMappings.push({ publicCompanyId: extension.companyId, authorityCompanyId: extension.authorityCompanyId, version: 1 });
    auth.authoritySnapshot.accounts.push({ id: extension.accountId, humanId: extension.humanId,
      companyIds: [extension.authorityCompanyId], status: "active" });
    auth.sessions.push({ id: extension.sessionId, principalId: extension.actorId, accountId: extension.accountId,
      status: "active", version: 1 });
    auth.authenticationEvidence.push({ ...structuredClone(template), id: extension.evidenceId,
      principalId: extension.actorId, sessionId: extension.sessionId });
    if (extension.grantIds && !byId(identity.accessSnapshots, extension.snapshotId)) identity.accessSnapshots.push({
      id: extension.snapshotId, principalKind: "customer-user", principalId: extension.actorId,
      capturedAt: identity.clock.now, projectionGeneration: identity.projectionGeneration,
      authorityState: "current", grantIds: extension.grantIds,
    });
  }
  return { auth, identity };
}

function recordFor(fixture, ref) {
  return (fixture.businessRecords ?? []).find((record) => same(record.ref, ref));
}
function versionFor(fixture, evidence) {
  return (fixture.fileVersions ?? []).find((version) => same(version.evidenceRef, evidence));
}
function scopeMatchesGrant(scope, grantScope, roleFamily) {
  if (!scope || !grantScope || scope.projectId !== grantScope.projectId) return false;
  if (grantScope.kind === "contract") return !!scope.contractId && scope.contractId === grantScope.contractId;
  if (grantScope.kind === "tender") return !!scope.tenderId && scope.tenderId === grantScope.tenderId;
  return grantScope.kind === "project" && roleFamily !== "Contractor";
}
function oneCompleteGrant(identity, facts, record, actor, now) {
  const snapshot = byId(identity.accessSnapshots, facts.snapshotId);
  const grant = byId(identity.grants, facts.grantId);
  const role = byId(identity.roles, grant?.roleId);
  const project = byId(identity.projects, record.scope.projectId);
  if (!snapshot || !grant || !role || !project || !validScopeGrant(grant) ||
    snapshot.principalKind !== "customer-user" || snapshot.principalId !== actor.id ||
    snapshot.authorityState !== "current" || snapshot.projectionGeneration !== identity.projectionGeneration ||
    !snapshot.grantIds.includes(grant.id) || actor.status !== "active" ||
    grant.customerUserId !== actor.id || grant.companyId !== actor.companyId || grant.status !== "active" ||
    !activeAt(grant, now) || !grant.permissionIds.includes(record.requiredGrantPermission) ||
    !role.permissionIds.includes(record.requiredGrantPermission) ||
    !scopeMatchesGrant(record.scope, grant.scope, role.roleFamily) ||
    !(grant.restrictions.phases.includes("ALL_PHASES") || grant.restrictions.phases.includes(record.phase)) ||
    !(grant.restrictions.disciplines.includes("ALL_DISCIPLINES") || grant.restrictions.disciplines.includes(record.discipline)) ||
    !(grant.restrictions.recordStates.includes("ALL_RECORD_STATES") || grant.restrictions.recordStates.includes(record.state))) return false;
  if (role.roleFamily === "Owner") return project.ownerCompanyId === actor.companyId;
  if (role.roleFamily === "Contractor") return identity.foreignReferences.contracts.some((contract) =>
    contract.id === record.scope.contractId && contract.projectId === record.scope.projectId &&
    contract.contractorCompanyId === actor.companyId && contract.status === "active");
  if (role.roleFamily !== "Consultant") return false;
  if (record.phase === "Design") return identity.foreignReferences.designAppointments.some((appointment) =>
    appointment.projectId === record.scope.projectId && appointment.consultantCompanyId === actor.companyId &&
    appointment.authorisedRoleIds.includes(grant.roleId) && appointment.status === "effective" && activeAt(appointment, now));
  return record.phase === "Execution" && identity.foreignReferences.executionAppointments.some((appointment) =>
    appointment.projectId === record.scope.projectId && appointment.contractId === record.scope.contractId &&
    appointment.consultantCompanyId === actor.companyId && appointment.status === "effective" && activeAt(appointment, now));
}

function fieldEligible(fixture, sourceRecord, version) {
  if (sourceRecord?.ref.recordType !== "shop-drawing-revision") return false;
  const designVersion = version?.sourceDesignEvidenceRef && versionFor(fixture, version.sourceDesignEvidenceRef);
  const design = designVersion && recordFor(fixture, designVersion.evidenceRef.owningBusinessVersion);
  return ["approved", "approved-with-comments"].includes(sourceRecord.state) && !sourceRecord.superseded &&
    design?.state === "approved" && !design.majorCommentsOpen && !design.superseded;
}

// Eligibility is an owning-module fact check, not a viewer or approval command.
export function evaluateFieldUseSelection(fixture, fileVersionId) {
  const version = (fixture.fileVersions ?? []).find((item) => item.evidenceRef.fileVersionId === fileVersionId);
  const record = version && recordFor(fixture, version.evidenceRef.owningBusinessVersion);
  return !!record && record.fieldUseEligible === true && fieldEligible(fixture, record, version);
}

function currentConversion(fixture, evidence, viewId) {
  const events = (fixture.conversions ?? []).filter((conversion) =>
    same(conversion.sourceEvidenceRef, evidence) && conversion.requestedViewId === viewId);
  if (!events.length) return undefined;
  const sequence = Math.max(...events.map((event) => event.sequence));
  return events.filter((event) => event.sequence === sequence).sort((a, b) => when(b.reportedAt) - when(a.reportedAt))[0];
}
function safeAllowed(code, source, record, requestedView, asset) {
  const response = {
    outcome: "allowed", code, fileVersionId: source.evidenceRef.fileVersionId, requestedView,
    recordState: record.state, fieldUseEligible: record.fieldUseEligible, superseded: record.superseded,
  };
  if (asset) response.assetId = asset.id;
  if (source.sourceDesignEvidenceRef)
    response.sourceDesignFileVersionId = source.sourceDesignEvidenceRef.fileVersionId;
  return response;
}

// Only the closed selector is public. Authentication, snapshot, grant, record permission,
// issue membership, conversion state and asset registry are separate trusted inputs.
export function evaluatePrivateAccess(fixture, scenario) {
  const request = scenario?.request;
  if (!request || !validRequest(request)) return denied("not-found");
  const facts = byId(fixture.trustedFactSets, scenario?.trustedFactSetId);
  const asset = byId(fixture.assets, request.assetId);
  const source = asset && versionFor(fixture, asset.sourceEvidenceRef);
  if (!facts || !asset || !source || !same(asset.sourceEvidenceRef, source.evidenceRef) ||
    source.evidenceRef.fileId !== request.applicationFileId ||
    source.evidenceRef.fileVersionId !== request.fileVersionId) return denied("not-found");
  const linked = recordFor(fixture, facts.recordRef);
  const sourceRecord = recordFor(fixture, source.evidenceRef.owningBusinessVersion);
  if (!linked || !sourceRecord || !same(sourceRecord.scope, source.evidenceRef.scope) ||
    !same(linked.scope, source.evidenceRef.scope)) return denied();
  const { auth, identity } = authSources(fixture);
  const evidence = byId(auth.authenticationEvidence, facts.authenticationEvidenceId);
  const actor = byId(identity.customerUsers, facts.actorId);
  const now = when(fixture.clock?.now);
  if (!evidence || !actor || evidence.principalId !== actor.id ||
    deriveAuthenticationState(auth, evidence) !== "valid" || !Number.isFinite(now) ||
    !oneCompleteGrant(identity, facts, linked, actor, now)) return denied();
  if (facts.readCaseId) {
    const readCase = byId(auth.readCases, facts.readCaseId);
    const read = readCase && deriveReadAuthentication(auth, readCase.id);
    if (!readCase || readCase.evidenceId !== evidence.id || read.authenticationState !== "valid" ||
      !read.projectIds.includes(linked.scope.projectId)) return denied();
  }
  const permission = facts.recordPermission;
  if (!permission || permission.status !== "current" || permission.actorId !== actor.id ||
    !same(permission.recordRef, linked.ref) || !same(permission.scope, linked.scope) ||
    permission.recordVersion !== linked.permissionVersion || !permission.actions.includes(request.action) ||
    linked.sealed || sourceRecord.sealed) return denied();
  if (facts.issuedManifestId) {
    const manifest = byId(fixture.issuedManifests, facts.issuedManifestId);
    if (!manifest || !same(manifest.recordRef, linked.ref) ||
      !manifest.members.some((member) => same(member, source.evidenceRef))) return denied();
  } else if (!same(linked.ref, source.evidenceRef.owningBusinessVersion)) return denied();
  if (sourceRecord.fieldUseEligible !== fieldEligible(fixture, sourceRecord, source)) return denied();

  if (["source-view", "source-download", "export"].includes(request.action)) {
    return asset.kind === "source" && asset.available ? safeAllowed("available", source, sourceRecord, "source", asset) : denied("not-found");
  }
  if (request.action === "preview-view") {
    if (asset.kind !== "pdf-preview") return denied("not-found");
    return asset.available ? safeAllowed("available", source, sourceRecord, "preview", asset) : denied("not-found");
  }
  if (request.action !== "cad-view") return denied("not-found");
  const conversion = currentConversion(fixture, source.evidenceRef, request.viewId);
  const derivative = conversion?.status === "ready" && byId(fixture.assets, conversion.resultAssetId);
  const exactDerivative = derivative?.kind === "derivative" && derivative.available &&
    derivative.viewId === request.viewId && same(derivative.sourceEvidenceRef, source.evidenceRef);
  if (request.requestKind === "resource" || request.requestKind === "refresh") {
    return asset.kind === "derivative" && exactDerivative && asset.id === derivative.id
      ? safeAllowed("available", source, sourceRecord, "cad", asset) : denied("not-found");
  }
  if (asset.kind !== "source" || !asset.available) return denied("not-found");
  if (exactDerivative) return safeAllowed("available", source, sourceRecord, "cad", derivative);
  const pdf = (fixture.assets ?? []).find((item) => item.kind === "pdf-preview" && item.available &&
    same(item.sourceEvidenceRef, source.evidenceRef));
  if (pdf && permission.actions.includes("preview-view")) return safeAllowed("pdf-fallback", source, sourceRecord, "cad", pdf);
  return safeAllowed(conversion?.status ?? "unavailable", source, sourceRecord, "cad");
}

export function derivePrivateAccessEffect(fixture, scenario) {
  return { decision: evaluatePrivateAccess(fixture, scenario), auditRequired: true, outboxRequired: false };
}

function semanticErrors(fixture) {
  const errors = [];
  const require = (ok, message) => { if (!ok) errors.push(message); };
  for (const criterion of ["BA-C07 AC1-6", "BA-D19 AC1-5", "BA-M14 AC1-5", "BA-M04 AC3"])
    require(fixture.provenance.sourceCriteria.includes(criterion), "provenance: missing " + criterion);
  require(fixture.provenance.decisions.includes("DEC-25"), "provenance: missing DEC-25");
  const groups = [["fileVersions", fixture.fileVersions], ["businessRecords", fixture.businessRecords],
    ["assets", fixture.assets], ["conversions", fixture.conversions], ["issuedManifests", fixture.issuedManifests],
    ["manifestCorrections", fixture.manifestCorrections], ["decisionBindings", fixture.decisionBindings],
    ["trustedFactSets", fixture.trustedFactSets], ["accessScenarios", fixture.accessScenarios]];
  for (const [name, items] of groups) {
    const values = items.map((item) => name === "businessRecords" ? JSON.stringify(item.ref) : item.id);
    for (const duplicate of duplicateValues(values)) errors.push(name + ": duplicate identity " + duplicate);
  }
  for (const key of ["actorId", "evidenceId", "sessionId"]) for (const duplicate of
    duplicateValues(fixture.authExtensions.map((item) => item[key])))
    errors.push("authExtensions: duplicate " + key + " " + duplicate);
  for (const duplicate of duplicateValues(fixture.fileVersions.map((item) => item.evidenceRef.fileVersionId)))
    errors.push("fileVersions: reused immutable fileVersionId " + duplicate);
  for (const version of fixture.fileVersions) {
    const e = version.evidenceRef;
    const owner = recordFor(fixture, e.owningBusinessVersion);
    const uploader = byId(sourceIdentity.customerUsers, version.uploaderActorId);
    require(!!owner && same(owner.scope, e.scope), "fileVersions/" + version.id + ": owner record or complete scope pin differs");
    require(!!uploader && uploader.companyId === version.uploaderCompanyId, "fileVersions/" + version.id + ": uploader/company provenance differs");
    if (version.lifecycle === "replacement") {
      const previous = fixture.fileVersions.find((item) => item.evidenceRef.fileVersionId === version.replacesFileVersionId);
      require(!!previous && previous.evidenceRef.fileId === e.fileId && previous.evidenceRef.fileVersionId !== e.fileVersionId &&
        previous.evidenceRef.objectVersionId !== e.objectVersionId &&
        same(version.correction?.linkedRecordRef, e.owningBusinessVersion) &&
        when(version.correction?.serverTime) >= when(previous.serverRecordedAt),
      "fileVersions/" + version.id + ": replacement provenance or object version differs");
    }
    if (e.owningBusinessVersion.recordType === "shop-drawing-revision") {
      const design = version.sourceDesignEvidenceRef && versionFor(fixture, version.sourceDesignEvidenceRef);
      require(!!design && design.evidenceRef.owningBusinessVersion.recordType === "design-drawing-revision" &&
        same(design.evidenceRef.scope, e.scope), "fileVersions/" + version.id + ": exact source design pin differs");
    }
    require(fixture.assets.filter((asset) => asset.kind === "source" && asset.available &&
      same(asset.sourceEvidenceRef, e)).length === 1,
      "fileVersions/" + version.id + ": registered original is missing");
  }
  for (const record of fixture.businessRecords) require(record.fieldUseEligible === fieldEligible(
    fixture, record, fixture.fileVersions.find((item) => same(item.evidenceRef.owningBusinessVersion, record.ref))),
  "businessRecords/" + JSON.stringify(record.ref) + ": field-use eligibility differs from owning decisions");
  for (const kind of ["transmittal", "tender-package", "bid", "inspection-request", "ipc"])
    require(fixture.issuedManifests.some((item) => item.kind === kind), "issuedManifests: missing " + kind);
  for (const manifest of fixture.issuedManifests) {
    const record = recordFor(fixture, manifest.recordRef);
    require(!!record && record.ref.recordType === manifest.kind, "issuedManifests/" + manifest.id + ": owning record differs");
    for (const member of manifest.members) {
      const version = versionFor(fixture, member);
      require(!!version && same(record?.scope, member.scope) && when(version?.serverRecordedAt) <= when(manifest.issuedAt),
        "issuedManifests/" + manifest.id + ": immutable member, scope or issue time differs");
    }
  }
  for (const correction of fixture.manifestCorrections) {
    const original = byId(fixture.issuedManifests, correction.originalManifestId);
    const replacement = byId(fixture.issuedManifests, correction.replacementManifestId);
    require(!!original && !!replacement && original.id !== replacement.id && original.kind === replacement.kind &&
      original.recordRef.recordId === replacement.recordRef.recordId &&
      original.recordRef.businessVersion < replacement.recordRef.businessVersion &&
      when(original.issuedAt) < when(correction.serverTime) && when(correction.serverTime) <= when(replacement.issuedAt) &&
      original.members.every((member) => !replacement.members.some((next) => same(next, member))),
    "manifestCorrections/" + correction.id + ": correction does not preserve distinct issue history");
  }
  for (const binding of fixture.decisionBindings) {
    const record = recordFor(fixture, binding.recordRef);
    const manifest = fixture.issuedManifests.find((item) => same(item.recordRef, binding.recordRef));
    require(!!record && binding.evidenceRefs.every((ref) => !!versionFor(fixture, ref) &&
      (manifest ? manifest.members.some((member) => same(member, ref)) : same(ref.owningBusinessVersion, record.ref))),
    "decisionBindings/" + binding.id + ": decision/signature relabels exact evidence");
  }
  for (const asset of fixture.assets) require(!!versionFor(fixture, asset.sourceEvidenceRef),
    "assets/" + asset.id + ": source version/scope/checksum pin differs");
  const attempts = new Map();
  const attemptSequences = new Map();
  for (const conversion of fixture.conversions) {
    const key = conversion.attemptId;
    const prior = attempts.get(key);
    const sourceVersion = versionFor(fixture, conversion.sourceEvidenceRef);
    require(!!sourceVersion && when(conversion.reportedAt) >= when(sourceVersion.serverRecordedAt) &&
      when(conversion.reportedAt) <= when(fixture.clock.now) &&
      (!prior || (same(prior.sourceEvidenceRef, conversion.sourceEvidenceRef) &&
        prior.requestedViewId === conversion.requestedViewId && prior.sequence === conversion.sequence)),
    "conversions/" + conversion.id + ": attempt/source/view pin differs");
    if (!prior) attempts.set(key, conversion);
    const sequenceKey = JSON.stringify([conversion.sourceEvidenceRef, conversion.requestedViewId, conversion.sequence]);
    const sequenceOwner = attemptSequences.get(sequenceKey);
    require(!sequenceOwner || sequenceOwner === key,
      "conversions/" + conversion.id + ": ambiguous attempt sequence for source/view");
    attemptSequences.set(sequenceKey, key);
    if (conversion.status === "ready") {
      const asset = byId(fixture.assets, conversion.resultAssetId);
      require(!!asset && asset.kind === "derivative" && asset.viewId === conversion.requestedViewId &&
        same(asset.sourceEvidenceRef, conversion.sourceEvidenceRef),
      "conversions/" + conversion.id + ": ready asset is not this source/view");
      require(fixture.conversions.some((item) => item.attemptId === key && item.status === "accepted" &&
        when(item.reportedAt) < when(conversion.reportedAt)),
      "conversions/" + conversion.id + ": ready output has no earlier accepted attempt");
    }
    require(fixture.conversions.filter((item) => item.attemptId === key &&
      ["ready", "failed", "unsupported"].includes(item.status)).length <= 1,
    "conversions/" + conversion.id + ": repeated terminal outcome");
  }
  for (const facts of fixture.trustedFactSets) {
    const record = recordFor(fixture, facts.recordRef);
    require(!!record && same(facts.recordPermission.recordRef, facts.recordRef) &&
      same(facts.recordPermission.scope, record.scope) &&
      facts.recordPermission.actorId === facts.actorId,
    "trustedFactSets/" + facts.id + ": linked record authority tuple differs");
  }
  for (const scenario of fixture.accessScenarios) {
    const effect = derivePrivateAccessEffect(fixture, scenario);
    require(same(effect.decision, scenario.expectedResponse),
      "accessScenarios/" + scenario.id + ": response differs from current trusted facts");
    require(effect.auditRequired && !effect.outboxRequired,
      "accessScenarios/" + scenario.id + ": access obligation differs");
  }
  for (const item of fixture.shopSubmissionCases) {
    const shop = recordFor(fixture, item.shopRecordRef);
    const shopVersion = fixture.fileVersions.find((version) => same(version.evidenceRef.owningBusinessVersion, item.shopRecordRef));
    const designVersion = versionFor(fixture, item.designEvidenceRef);
    const design = designVersion && recordFor(fixture, designVersion.evidenceRef.owningBusinessVersion);
    const state = design?.majorCommentsOpen ? "unresolved-major" : design?.state;
    const expected = state === "approved" || (state === "unapproved" && item.confirmed) ? "submitted-for-review" : "denied";
    require(!!shop && shop.ref.recordType === "shop-drawing-revision" && !!design &&
      same(shopVersion?.sourceDesignEvidenceRef, item.designEvidenceRef) &&
      item.designState === state && item.outcome === expected &&
      item.warningLogged === (state === "unapproved" && item.confirmed) && !item.fieldUseEligible,
    "shopSubmissionCases/" + item.id + ": review warning or field use differs");
  }
  for (const item of fixture.fieldSelectionCases) require(
    evaluateFieldUseSelection(fixture, item.fileVersionId) === item.expectedEligible,
    "fieldSelectionCases/" + item.id + ": exact field instruction eligibility differs");
  return errors;
}

export function validateControlledEvidence({ overrideFixture } = {}) {
  const fixture = overrideFixture ?? json(fixturePath);
  const validate = ajv.getSchema(fixtureSchemaId);
  if (!validate) return ["Missing Controlled Evidence fixture schema"];
  if (!validate(fixture)) return validate.errors.map((error) =>
    "fixture" + (error.instancePath || "/") + ": " + error.message);
  return semanticErrors(fixture);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const errors = validateControlledEvidence();
  if (errors.length) { console.error(errors.join("\n")); process.exitCode = 1; }
  else console.log("Controlled Evidence synthetic contract valid");
}

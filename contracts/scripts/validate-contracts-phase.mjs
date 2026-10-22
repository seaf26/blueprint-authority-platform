import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join } from "node:path";

import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";

const root = fileURLToPath(new URL("..", import.meta.url));
const schemaDirectory = join(root, "schemas");
const fixturePath = join(root, "fixtures", "contracts-phase.fixture.json");
const fixtureSchemaId = "https://blueprint-authority.local/contracts/contracts-phase-fixture/v1";

const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));
const sameRef = (left, right) => Boolean(left && right) && left.recordType === right.recordType && left.recordId === right.recordId && left.businessVersion === right.businessVersion;
const sameScope = (left, right) => Boolean(left && right) && Object.entries(left).every(([key, value]) => right[key] === value) && Object.entries(right).every(([key, value]) => left[key] === value);
const sameProjectContractScope = (left, right) => Boolean(left && right) && left.projectId === right.projectId && left.contractId === right.contractId;
const sameEvidence = (left, right) => Boolean(left && right) && left.fileVersionId === right.fileVersionId && left.fileId === right.fileId && left.objectVersionId === right.objectVersionId && left.checksumSha256 === right.checksumSha256 && sameScope(left.scope, right.scope) && sameRef(left.owningBusinessVersion, right.owningBusinessVersion);

function validator() {
  const ajv = new Ajv2020({ allErrors: true, strict: true });
  addFormats(ajv);
  for (const name of readdirSync(schemaDirectory).filter((entry) => entry.endsWith(".json")).sort()) ajv.addSchema(readJson(join(schemaDirectory, name)));
  return ajv;
}

function contractFor(fixture, ref) {
  return fixture.facts.contracts.find((contract) => sameRef(contract.ref, ref));
}

function currentGrant(fixture, command, contract) {
  const grant = fixture.facts.grants.find((candidate) => candidate.grantId === command.grantId);
  return grant?.status === "active" && sameScope(grant.scope, contract?.scope) ? grant : undefined;
}

function authorizedSignature(fixture, signature, contract, requiredRole) {
  return signature.role === requiredRole && signature.businessVersion === contract.ref.businessVersion && fixture.facts.grants.some((grant) =>
    grant.status === "active" && grant.actions.includes("contract.record-signature") && sameScope(grant.scope, contract.scope) &&
    grant.actorId === signature.actorId && grant.companyId === signature.companyId && grant.role === signature.role);
}

function contractHasSameVersionSignatures(fixture, contract) {
  return ["OwnerCEO", "ContractorDirector"].every((role) => contract.signatures.some((signature) => authorizedSignature(fixture, signature, contract, role)));
}

function handoverUnlocks(fixture, contract) {
  const handover = fixture.facts.handover.find((candidate) => sameRef(candidate.contractRef, contract.ref) && sameScope(candidate.scope, contract.scope));
  if (!handover || !handover.effectiveDate) return false;
  return ["OwnerProjectManager", "ContractorSiteManager", "ExecutionResidentEngineer"].every((role) => handover.signatures.some((signature) =>
    signature.role === role && signature.businessVersion === handover.ref.businessVersion && fixture.facts.grants.some((grant) =>
      grant.status === "active" && sameScope(grant.scope, contract.scope) && grant.actorId === signature.actorId && grant.companyId === signature.companyId && grant.role === role)));
}

function acceptedLoaMatches(fixture, contract) {
  const loa = fixture.facts.loaAcceptances.find((candidate) => sameRef(candidate.ref, contract.acceptedLoa));
  if (!loa || !loa.accepted || !sameScope(loa.scope, contract.scope)) return false;
  return loa.awardedCompanyId === contract.awardedCompanyId && loa.awardedScope === contract.awardedScope && sameRef(loa.tender, contract.acceptedTender) &&
    loa.addenda.length === contract.acceptedAddenda.length && loa.addenda.every((item, index) => sameRef(item, contract.acceptedAddenda[index]));
}

function exactContractTerms(contract) {
  return contract.signedTermsEvidenceRefs.every((evidence) => sameRef(evidence.owningBusinessVersion, contract.ref) && sameScope(evidence.scope, contract.scope));
}

function deriveOutcome(fixture, transition) {
  const phaseCommand = transition.command;
  const command = phaseCommand.command;
  const contract = contractFor(fixture, command.target);
  if (!contract || !sameRef(command.businessVersion, command.target) || command.expectedConcurrencyVersion !== contract.versions.concurrencyVersion) return "denied";
  const grant = currentGrant(fixture, phaseCommand, contract);
  if (!grant || !grant.actions.includes(phaseCommand.action) || command.commandType !== phaseCommand.action) return "denied";
  const completed = command.retryKey && fixture.completedCommands.find((entry) => entry.retryKey === command.retryKey);
  if (completed) {
    if (completed.inputFingerprint !== command.inputFingerprint || completed.grantId !== phaseCommand.grantId || completed.action !== phaseCommand.action || !sameRef(completed.target, command.target)) return "conflict";
    return "historical-result";
  }
  if (phaseCommand.action === "contract.create-draft") return acceptedLoaMatches(fixture, contract) && exactContractTerms(contract) ? "committed" : "denied";
  if (phaseCommand.action === "contract.record-signature") return contractHasSameVersionSignatures(fixture, contract) && exactContractTerms(contract) ? "committed" : "denied";
  if (phaseCommand.action === "site.activate") return contract.state === "Active" && handoverUnlocks(fixture, contract) ? "committed" : "denied";
  if (phaseCommand.action === "shop.submit") {
    const design = fixture.facts.designRevisions.find((item) => sameRef(item.ref, phaseCommand.designRevision));
    if (!contract.permittedSubmitterRoles.includes(grant.role) || !design || !sameProjectContractScope(design.scope, contract.scope)) return "denied";
    return design.approval === "Approved" || phaseCommand.confirmedDesignWarning === true ? "committed" : "denied";
  }
  if (phaseCommand.action === "shop.decide") {
    const design = fixture.facts.designRevisions.find((item) => sameRef(item.ref, phaseCommand.designRevision));
    const assigned = fixture.facts.shopAssignment.reviewerGrantId === phaseCommand.grantId && sameRef(fixture.facts.shopAssignment.contractRef, contract.ref);
    if (!assigned || grant.selfDesignApproval || !design || !sameProjectContractScope(design.scope, contract.scope)) return "denied";
    if (["Approved", "ApprovedWithComments"].includes(phaseCommand.decision) && (design.approval !== "Approved" || design.majorCommentsOpen)) return "denied";
    return "committed";
  }
  if (phaseCommand.action === "programme.approve") {
    const programme = fixture.facts.programme;
    return sameRef(programme.contractRef, contract.ref) && (programme.completionMatchesContract || (grant.role === "ExecutionResidentEngineer" && programme.residentEngineerOverride.present && programme.residentEngineerOverride.reason.length > 0)) ? "committed" : "denied";
  }
  return "denied";
}

function semanticErrors(fixture) {
  const errors = [];
  const requiredCriteria = ["BA-M01.1-4", "BA-M02.1-4", "BA-M03.1-4", "BA-M04.1-4", "BA-M05.1-3", "BA-M06.1-4", "BA-M08.1-4", "BA-M09.1-4", "BA-M10.1-4", "BA-M11.1-4", "BA-M12.1-4", "BA-M13.1-4", "BA-M14.1-5", "BA-PEN03.1-4", "BA-PEN05.2-3", "G2", "G3"];
  for (const criterion of requiredCriteria) if (!fixture.provenance.sourceCriteria.includes(criterion)) errors.push(`provenance: missing ${criterion}`);
  for (const decision of ["DEC-20", "DEC-24", "DEC-25", "DEC-26"]) if (!fixture.provenance.decisions.includes(decision)) errors.push(`provenance: missing ${decision}`);
  for (const contract of fixture.facts.contracts) {
    if (contract.ref.recordType !== "contract" || contract.ref.businessVersion !== contract.versions.businessVersion) errors.push(`contract/${contract.ref.recordId}: version facts disagree`);
    if (!acceptedLoaMatches(fixture, contract) && contract.ref.recordId.endsWith("001")) errors.push(`contract/${contract.ref.recordId}: accepted LOA inheritance is not exact`);
    if (!exactContractTerms(contract)) errors.push(`contract/${contract.ref.recordId}: terms evidence is not immutable for this version and scope`);
  }
  const eventById = new Map(fixture.events.map((event) => [event.eventId, event]));
  const seenRetries = new Set();
  for (const item of fixture.completedCommands) {
    if (seenRetries.has(item.retryKey)) errors.push(`completedCommands: duplicate retryKey ${item.retryKey}`);
    seenRetries.add(item.retryKey);
    if (!eventById.has(item.result.eventId)) errors.push(`completedCommands/${item.retryKey}: result event is unknown`);
  }
  for (const transition of fixture.transitions) {
    const result = deriveOutcome(fixture, transition);
    if (transition.expected.outcome !== result) errors.push(`transitions/${transition.id}: derived outcome is ${result}`);
    const ids = transition.expected.eventIds;
    if (["denied", "conflict"].includes(result) && ids.length !== 0) errors.push(`transitions/${transition.id}: ${result} cannot emit an event`);
    if (["denied", "conflict"].includes(result) && !transition.expected.forbiddenEffects.includes("no mutation or event")) errors.push(`transitions/${transition.id}: denied/conflict outcome must forbid mutation and event`);
    if (result === "historical-result") {
      const prior = fixture.completedCommands.find((item) => item.retryKey === transition.command.command.retryKey);
      if (!prior || ids.length !== 1 || ids[0] !== prior.result.eventId) errors.push(`transitions/${transition.id}: retry must return stored event identity`);
    }
    if (result === "committed") {
      const event = eventById.get(ids[0]);
      const grant = fixture.facts.grants.find((item) => item.grantId === transition.command.grantId);
      if (ids.length !== 1 || !event || !sameRef(event.source, transition.command.command.target) || !sameScope(event.scope, contractFor(fixture, transition.command.command.target)?.scope) || event.payload.transition !== transition.command.action || event.causationId !== transition.command.command.commandId || event.attribution.actorId !== grant?.actorId || event.payload.evidenceRefs.length !== transition.command.command.evidenceRefs.length || event.payload.evidenceRefs.some((item, index) => !sameEvidence(item, transition.command.command.evidenceRefs[index]))) errors.push(`transitions/${transition.id}: committed event does not bind command, current actor and source`);
    }
    for (const eventId of ids) if (!eventById.has(eventId)) errors.push(`transitions/${transition.id}: expected event is unknown`);
  }
  return errors;
}

export function validateContractsPhase({ overrideFixture = {} } = {}) {
  const fixture = { ...readJson(fixturePath), ...overrideFixture };
  try {
    const validate = validator().getSchema(fixtureSchemaId);
    if (!validate) return [`Missing schema ${fixtureSchemaId}`];
    if (!validate(fixture)) return validate.errors.map((error) => `contracts-phase fixture${error.instancePath || "/"}: ${error.message}`);
  } catch (error) {
    return [`Schema compilation failed: ${error.message}`];
  }
  return semanticErrors(fixture);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const errors = validateContractsPhase();
  if (errors.length) {
    console.error(`Contracts phase validation failed:\n- ${errors.join("\n- ")}`);
    process.exitCode = 1;
  } else console.log("Contracts phase validation passed: synthetic contract facts and guards are coherent.");
}

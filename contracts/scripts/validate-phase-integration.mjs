import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { deriveTenderReadiness, validateDesign } from "./validate-design.mjs";
import { validateTenderContracts } from "./validate-tender.mjs";
import { validatePaymentsCloseoutContracts } from "./validate-payments-closeout.mjs";
import { validateContractsPhase } from "./validate-contracts-phase.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const schemaId = "https://blueprint-authority.local/contracts/phase-integration-fixture/v1";
const fixturePath = join(root, "fixtures", "phase-integration.fixture.json");
const schemaDirectory = join(root, "schemas");
const redocly = join(root, "node_modules", "@redocly", "cli", "bin", "cli.js");
const openApiFiles = ["openapi/v1.yaml", "openapi/access-delegation.yaml", "openapi/company-onboarding.yaml", "openapi/contract-signing.yaml", "openapi/contract-team-chat.yaml", "openapi/site-assistant.yaml", "openapi/site-voice-notes.yaml", "openapi/site-saved-on-site.yaml", "openapi/site-staff-tasks.yaml", "openapi/site-inspection-send.yaml", "openapi/site-drawing-markups.yaml", "openapi/two-step-sign-in.yaml", "openapi/site-forms.yaml", "openapi/payments-approved-payable.yaml", "openapi/project-activity.yaml", "openapi/tender-award.yaml", "openapi/tender-prequalification-questionnaire.yaml", "openapi/company-attendance.yaml", "openapi/company-workers.yaml", "openapi/company-leave.yaml", "openapi/company-overtime.yaml", "openapi/company-loans.yaml", "openapi/company-people.yaml", "openapi/company-rate-library.yaml", "openapi/purchasing.yaml", "openapi/equipment.yaml", "openapi/stock.yaml", "openapi/company-verification-recovery.yaml", "openapi/first-administrator.yaml", "openapi/phases/design.yaml", "openapi/phases/tender.yaml", "openapi/phases/contracts-phase.yaml", "openapi/phases/site.yaml", "openapi/phases/payments-closeout.yaml", "openapi/payments-money.yaml", "openapi/accounting.yaml"];

// Token-proved public steps of invitation acceptance and password reset (throttled; no bearer token exists yet).
const publicOnboardingOperations = new Set(["POST /api/v1/invitations/accept", "POST /api/v1/auth/forgot-password", "POST /api/v1/auth/reset-password", "POST /api/v1/auth/sign-in/start", "POST /api/v1/auth/sign-in/verify"]);

const json = (path) => JSON.parse(readFileSync(path, "utf8"));
const ref = (item) => `${item?.recordType}:${item?.recordId}:${item?.businessVersion}`;
const equal = (left, right) => JSON.stringify(left) === JSON.stringify(right);
const evidenceEqual = (left, right) => equal(left, right);
const canonicalJson = (value) => {
  if (Array.isArray(value)) return value.map(canonicalJson);
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonicalJson(value[key])]));
  }
  return value;
};
const sameOpenApiValue = (left, right) => JSON.stringify(canonicalJson(left)) === JSON.stringify(canonicalJson(right));

function connectedTenderSource(design, tender) {
  const joined = structuredClone(tender);
  const frozen = design.facts.freezeResults[0].frozenPackage;
  joined.facts.designSource.disciplinePackages[0] = {
    ref: structuredClone(frozen.ref), scope: structuredClone(frozen.scope),
    discipline: frozen.discipline, state: frozen.state,
    includedRevisions: structuredClone(frozen.includedRevisions),
  };
  joined.facts.designFreezes[0].ref = structuredClone(frozen.ref);
  joined.facts.package.designVersionRefs[0] = structuredClone(frozen.ref);
  joined.transitions.find((item) => item.id === "TN-PUBLISH-ALLOWED").command.sourceRefs[0] = structuredClone(frozen.ref);
  return joined;
}

function schemaValidator() {
  const schemas = readdirSync(schemaDirectory).filter((name) => name.endsWith(".json")).sort().map((name) => json(join(schemaDirectory, name)));
  const ids = schemas.map((schema) => schema.$id).filter(Boolean);
  if (new Set(ids).size !== ids.length) throw new Error("duplicate schema IDs discovered by flat schema scan");
  const ajv = new Ajv2020({ allErrors: true, strict: true });
  addFormats(ajv);
  for (const schema of schemas) ajv.addSchema(schema);
  return {
    fixture: ajv.getSchema(schemaId),
    event: ajv.getSchema("https://blueprint-authority.local/contracts/event-envelope/v2"),
    siteDecision: ajv.getSchema("https://blueprint-authority.local/contracts/site-contracts/v1#/$defs/GradeDecision"),
    siteQuantity: ajv.getSchema("https://blueprint-authority.local/contracts/site-contracts/v1#/$defs/AcceptedQuantity"),
    siteEvent: ajv.getSchema("https://blueprint-authority.local/contracts/site-contracts/v1#/$defs/SiteCommittedEvent"),
  };
}

export function compareOpenApiDocuments(documents) {
  const ids = new Set(); const errors = [];
  const aggregate = documents.get(openApiFiles[0]);
  if (aggregate) {
    const methods = ["get", "post", "put", "patch", "delete"];
    const aggregateOps = new Map();
    const phaseOps = new Set();
    for (const [path, item] of Object.entries(aggregate.paths || {})) for (const method of methods) {
      const operation = item[method];
      if (!operation) continue;
      const key = `${method.toUpperCase()} ${path}`;
      aggregateOps.set(key, operation);
      if (!operation.operationId) errors.push(`integration/openapi: missing operationId ${key}`);
      else if (ids.has(operation.operationId)) errors.push(`integration/openapi: duplicate operationId ${operation.operationId}`);
      else ids.add(operation.operationId);
      if (!Object.keys(operation.responses || {}).length) errors.push(`integration/openapi: missing responses ${key}`);
      if (key === "POST /api/v1/billing/subscription/paymob/callback") {
        if (!Array.isArray(operation.security) || operation.security.length !== 0) errors.push(`integration/openapi: public HMAC callback must explicitly disable BearerAuth ${key}`);
      } else if (publicOnboardingOperations.has(key)) {
        if (!Array.isArray(operation.security) || operation.security.length !== 0) errors.push(`integration/openapi: public onboarding operation must explicitly disable BearerAuth ${key}`);
      } else if (path !== "/api/v1/health" && !(operation.security || aggregate.security)?.some((entry) => Object.hasOwn(entry, "BearerAuth"))) errors.push(`integration/openapi: missing BearerAuth ${key}`);
    }
    for (const [file, document] of documents) {
      if (file === openApiFiles[0]) continue;
      for (const [path, item] of Object.entries(document.paths || {})) for (const method of methods) {
        const operation = item[method];
        if (!operation) continue;
        const aggregatePath = file === "openapi/phases/site.yaml" ? `/api/v1${path}` : path;
        const key = `${method.toUpperCase()} ${aggregatePath}`;
        phaseOps.add(key);
        const joined = aggregateOps.get(key);
        if (!joined) errors.push(`integration/openapi: aggregate missing ${key} from ${file}`);
        else if (joined.operationId !== operation.operationId || !sameOpenApiValue(joined.requestBody || null, operation.requestBody || null) || !sameOpenApiValue(joined.responses || {}, operation.responses || {})) errors.push(`integration/openapi: aggregate operation differs ${key} from ${file}`);
      }
    }
    const aggregateOnlyOperations = new Set([
      "GET /api/v1/health",
      "GET /api/v1/me",
      "POST /api/v1/me/password",
      "GET /api/v1/billing/subscription",
      "POST /api/v1/billing/subscription/paymob/callback",
      "GET /api/v1/projects",
      "POST /api/v1/projects",
      "GET /api/v1/projects/{projectId}",
      "PUT /api/v1/projects/{projectId}/settings/regional",
      "GET /api/v1/projects/{projectId}/evidence/{fileVersionId}/content",
    ]);
    for (const key of aggregateOnlyOperations) if (!aggregateOps.has(key)) errors.push(`integration/openapi: expected aggregate-only operation is missing ${key}`);
    for (const key of aggregateOps.keys()) if (!phaseOps.has(key) && !aggregateOnlyOperations.has(key)) errors.push(`integration/openapi: unexpected aggregate-only operation ${key}`);
    const expectedCount = phaseOps.size + aggregateOnlyOperations.size;
    if (aggregateOps.size !== expectedCount) errors.push(`integration/openapi: expected ${expectedCount} aggregate operations, found ${aggregateOps.size}`);
    const exposed = JSON.stringify([...aggregateOps.values()]);
    for (const forbidden of ['"objectVersionId":', '"checksumSha256":', '"objectKey":', '"bucket":', '"eventV2":']) if (exposed.includes(forbidden)) errors.push(`integration/openapi: public operation exposes ${forbidden}`);
  }
  return errors;
}

let aggregateOpenApiErrors;
function aggregateOpenApi() {
  if (aggregateOpenApiErrors) return aggregateOpenApiErrors;
  const errors = [];
  const directory = mkdtempSync(join(tmpdir(), "blueprint-phase-openapi-"));
  try {
    const documents = new Map();
    for (const file of openApiFiles) {
      const output = join(directory, `${file.replaceAll("/", "-")}.json`);
      try { execFileSync(process.execPath, [redocly, "bundle", file, "--dereferenced", "--output", output, "--ext", "json"], { cwd: root, stdio: "pipe" }); }
      catch { errors.push(`integration/openapi: cannot bundle ${file}`); continue; }
      documents.set(file, json(output));
    }
    errors.push(...compareOpenApiDocuments(documents));
  } finally { rmSync(directory, { recursive: true, force: true }); }
  aggregateOpenApiErrors = errors; return errors;
}

function semanticErrors(f, tenderSource, designSource) {
  const errors = [];
  const fail = (message, condition) => { if (!condition) errors.push(`integration/${message}`); };
  const companyIds = Object.values(f.companies).map((company) => company.id);
  fail("company: owner/consultant/contractor must be distinct", new Set(companyIds).size === 3);
  const user = (id) => f.authority.users.find((item) => item.id === id);
  const activeGrant = (name, role, company) => { const grant = f.authority.grants[name]; return grant?.status === "active" && grant.roleId === role && grant.companyId === company && grant.projectId === f.projectId && user(grant.userId)?.status === "active" && user(grant.userId)?.companyId === company && (!grant.contractId || grant.contractId === f.contract.ref.recordId); };
  const effectiveAppointment = (name, company) => { const appointment = f.authority.appointments[name]; const at = Date.parse(f.authority.asOf); return appointment?.sourceAgreementRef && appointment.companyId === company && appointment.projectId === f.projectId && (!appointment.contractId || appointment.contractId === f.contract.ref.recordId) && Date.parse(appointment.effectiveFrom) <= at && at < Date.parse(appointment.effectiveUntil); };
  fail("authority: Owner grant binds project owner and member company", f.authority.project.id === f.projectId && f.authority.project.ownerCompanyId === f.companies.owner.id && activeGrant("payments", "OwnerCEO", f.companies.owner.id));
  fail("authority: Contractor grant binds awarded contract and member company", activeGrant("contractor", "ContractorSiteEngineer", f.contract.contractorCompanyId));
  fail("authority: named active Design grant/appointment required", activeGrant("design", "Design.ProjectDirector", f.companies.consultant.id) && effectiveAppointment("design", f.companies.consultant.id));
  fail("authority: named active Site grant/execution appointment required", activeGrant("site", "ExecutionSiteEngineer", f.companies.consultant.id) && effectiveAppointment("execution", f.companies.consultant.id));
  const attempt = f.authority.sodAttempt;
  fail("authority: SoD denial beats combined active grants", activeGrant(attempt.submitGrant, "ContractorIpcSubmitter", f.companies.contractor.id) && activeGrant(attempt.certifyGrant, "QSCertifier", f.companies.contractor.id) && f.authority.grants[attempt.submitGrant].userId === attempt.submitterUserId && f.authority.grants[attempt.certifyGrant].userId === attempt.certifierUserId && attempt.submitterUserId === attempt.certifierUserId && attempt.contractId === f.contract.ref.recordId && f.authority.sodDenied === true);
  const expectedDisciplines = ["Architectural", "Structural", "MEP", "LowCurrent", "Civil"];
  fail("design: exact five current frozen discipline sources required before tender", f.design.freezes.length === 5 && expectedDisciplines.every((discipline) => f.design.freezes.filter((freeze) => freeze.discipline === discipline && freeze.state === "Frozen" && freeze.current === true && freeze.projectId === f.projectId).length === 1));
  const designFacts = structuredClone(designSource.facts);
  const frozenArchitectural = designFacts.freezeResults?.[0]?.frozenPackage;
  if (frozenArchitectural) designFacts.disciplinePackages[0] = frozenArchitectural;
  const readiness = deriveTenderReadiness(designFacts);
  const sourceFreezes = readiness.freezeRefs.map((item, index) => ({ discipline: expectedDisciplines[index], ref: item.packageRef, projectId: designFacts.disciplinePackages[index].scope.projectId, state: "Frozen", current: true }));
  fail("design: actual post-freeze result must produce five exact Tender sources", readiness.ready && equal(f.design.freezes, sourceFreezes) && equal(tenderSource.facts.package.designVersionRefs, readiness.freezeRefs.map((item) => item.packageRef)) && equal(tenderSource.facts.designFreezes.map((item) => item.ref), readiness.freezeRefs.map((item) => item.packageRef)));
  const originalDrawings = designFacts.disciplinePackages.flatMap((item) => item.includedRevisions.map((member) => member.sourceEvidence));
  fail("design: all original drawing revisions and pins must enter Tender publication", originalDrawings.length === 6 && equal(tenderSource.facts.package.documentVersions.drawings, originalDrawings) && equal(tenderSource.facts.designSource.disciplinePackages.flatMap((item) => item.includedRevisions.map((member) => member.sourceEvidence)), originalDrawings));
  fail("tender: project must match shared lineage", f.tender.projectId === f.projectId);
  fail("tender: exact frozen Design sources required", f.tender.freezeRefs.length === f.design.freezes.length && f.tender.freezeRefs.every((source) => f.design.freezes.some((freeze) => ref(freeze.ref) === ref(source) && freeze.state === "Frozen" && freeze.current)));
  const award = f.tender.awardHandoff;
  fail("contracts: exact awarded Tender bid and team handoff", equal(award, f.contract.awardHandoff) && award.tenderRef.recordId === f.tender.packageRef.recordId && equal(award.packageRef, f.tender.packageRef) && award.bidRef.recordType === "tender.bid" && award.bidRef.businessVersion === award.bidVersion && award.baseBidVersion === award.bidVersion && award.baseScopeRef.recordType === "tender.bid-scope" && award.baseScopeRef.recordId === award.bidRef.recordId && award.baseScopeRef.businessVersion === award.baseBidVersion && (award.optionType !== "alternative" || (!!award.alternativeId && award.alternativeVersion > 0)) && award.teamMembers.length > 0 && award.teamMembers.every((member) => !!member.memberId && member.teamVersion > 0 && !!member.cvFileVersionId && member.cvVersion > 0));
  const handoff = tenderSource.facts.handoff;
  const packageFacts = tenderSource.facts.package;
  const acceptance = tenderSource.facts.loaAcceptance;
  fail("tender: accepted committed handoff must bind actual package, LOA, acceptance and company", equal(f.tender.packageRef, handoff.packageRef) && equal(f.tender.loaRef, handoff.acceptedLoaRef) && equal(f.tender.acceptanceRef, handoff.acceptanceRef) && equal(f.tender.acceptanceEvidence, handoff.acceptanceEvidenceRef) && equal(handoff.acceptanceEvidenceRef, acceptance.evidenceRef) && equal(handoff.acceptanceRef, acceptance.ref) && equal(handoff.acceptedLoaRef, acceptance.issuedLoaRef) && acceptance.companyId === f.companies.contractor.id && packageFacts.scope.projectId === f.projectId && equal(f.tender.freezeRefs, packageFacts.designVersionRefs) && f.tender.sectionNumber === handoff.sectionNumber);
  fail("tender: accepted addenda must resolve to issued same-package source records", equal(f.tender.addendumRefs, handoff.addendumNumbers.map((number) => tenderSource.facts.addenda.find((item) => item.number === number && item.packageId === packageFacts.id && item.packageVersion === packageFacts.businessVersion && item.state === "issued")?.ref)));
  fail("contracts: accepted LOA references, scoped evidence and signed contract required", f.contract.projectId === f.projectId && f.contract.contractorCompanyId === f.companies.contractor.id && equal(f.contract.acceptedLoaRef, f.tender.loaRef) && equal(f.contract.acceptanceRef, f.tender.acceptanceRef) && evidenceEqual(f.contract.acceptanceEvidence, f.tender.acceptanceEvidence) && equal(f.contract.packageRef, f.tender.packageRef) && equal(f.contract.acceptedAddenda, f.tender.addendumRefs) && f.contract.sectionNumber === f.tender.sectionNumber && Number.isInteger(f.contract.awardValueMinor) && /^[A-Z]{3}$/.test(f.contract.currency) && f.contract.state === "Active" && f.contract.signatures.length === 2 && f.contract.signatures.every((item) => item.businessVersion === f.contract.ref.businessVersion) && f.contract.signatures.some((item) => item.role === "OwnerCEO" && item.companyId === f.companies.owner.id) && f.contract.signatures.some((item) => item.role === "ContractorDirector" && item.companyId === f.companies.contractor.id));
  const penalty = packageFacts.documentVersions.penaltyRules;
  const suppliedRules = f.penalties.suppliedRulesVersions.filter((item) => equal(item.ref, f.tender.penaltyRulesMapping.rulesVersionRef));
  fail("tender: original issued penalty evidence and supplied Penalties rules mapping required", evidenceEqual(f.tender.issuedPenaltyEvidence, penalty) && evidenceEqual(f.tender.penaltyRulesMapping.issuedEvidence, penalty) && equal(f.tender.penaltyRulesMapping.packageRef, f.tender.packageRef) && f.tender.penaltyRulesMapping.projectId === f.projectId && equal(f.contract.penaltyRulesRef, f.tender.penaltyRulesMapping.rulesVersionRef) && f.contract.penaltyRulesRef.recordType === "penalty-rules" && f.contract.penaltyRulesRef.businessVersion > 0 && suppliedRules.length === 1 && suppliedRules[0].projectId === f.projectId && equal(suppliedRules[0].packageRef, f.tender.packageRef) && suppliedRules[0].issuedFileVersionId === penalty.fileVersionId && evidenceEqual(suppliedRules[0].issuedEvidence, penalty));
  const handover = f.contract.handover;
  const handoverRoles = { owner: ["ownerPm", "OwnerProjectManager"], contractor: ["contractorManager", "ContractorSiteManager"], consultant: ["residentEngineer", "ExecutionResidentEngineer"] };
  fail("site: project/contract and exact three-party handover required", f.site.projectId === f.projectId && f.site.contractId === f.contract.ref.recordId && equal(f.site.handover.contractRef, f.contract.ref) && equal(f.contract.requiredHandoverRef, f.site.handover.ref) && equal(handover.ref, f.contract.requiredHandoverRef) && equal(handover.contractRef, f.contract.ref) && handover.scope.projectId === f.projectId && handover.scope.contractId === f.contract.ref.recordId && handover.scope.companyId === f.companies.contractor.id && f.site.handover.signers.length === 3 && handover.signatures.length === 3 && Object.entries(handoverRoles).every(([party, [grantName, role]]) => { const company = f.companies[party].id; const signer = f.site.handover.signers.find((item) => item.role === party); const source = handover.signatures.find((item) => item.role === role); return activeGrant(grantName, role, company) && signer && source && signer.actorId === source.actorId && source.actorId === f.authority.grants[grantName].userId && signer.companyId === company && source.companyId === company && signer.handoverVersion === handover.ref.businessVersion && source.businessVersion === handover.ref.businessVersion && (party !== "consultant" || source.actorId === f.authority.appointments.execution.residentEngineerActorId); }));
  const fieldEntry = f.contract.fieldRegister.find((entry) => equal(entry.shopRef, f.site.shopDrawing.ref));
  fail("site: programme pending permits valid G3 and exact field register", f.site.programme.state === "pending" && f.site.shopDrawing.fieldEligible === true && f.site.shopDrawing.status === "approved-for-field" && equal(f.site.fieldRevision.shopRef, f.site.shopDrawing.ref) && f.design.freezes.some((freeze) => equal(freeze.ref, f.site.fieldRevision.sourceRef)) && fieldEntry?.state === "approved-for-field" && equal(fieldEntry.sourceDesignRef, f.site.fieldRevision.sourceRef) && evidenceEqual(fieldEntry.evidence, f.site.shopDrawing.evidence));
  fail("site: SLA hours come from named contract configuration", equal(f.site.slaHours, f.contract.configuration.siteInspectionSlaHours) && Number.isInteger(f.site.slaHours.standard) && f.site.slaHours.standard > 0 && Number.isInteger(f.site.slaHours.complex) && f.site.slaHours.complex > 0);
  const decisions = f.site.producerDecisions;
  const quantities = f.site.acceptedQuantities;
  const events = f.site.sourceEvents;
  fail("site: foreign shop and inspection photo pins keep original source ownership", f.site.shopDrawing.evidence.owningBusinessVersion.recordType === "shop-drawing" && equal(f.site.shopDrawing.evidence.owningBusinessVersion, f.site.shopDrawing.ref) && f.site.shopDrawing.evidence.scope.projectId === f.projectId && f.site.shopDrawing.evidence.scope.contractId === f.contract.ref.recordId && f.site.shopDrawing.evidence.scope.companyId === f.companies.contractor.id && f.site.inspectionEvidence.length === decisions.length && decisions.every((decision) => { const photo = f.site.inspectionEvidence.find((item) => equal(item.irRef, decision.irRef)); return photo && evidenceEqual(decision.evidenceRefs[0], f.site.shopDrawing.evidence) && evidenceEqual(decision.evidenceRefs[1], photo.evidence) && photo.evidence.scope.projectId === f.projectId && photo.evidence.scope.contractId === f.contract.ref.recordId && photo.evidence.scope.companyId === f.companies.consultant.id && photo.evidence.owningBusinessVersion.recordType === "inspection-evidence"; }));
  fail("site: each decision is bound to an actual typed source event and original evidence", decisions.length === 5 && events.length === decisions.length && new Set(events.map((item) => item.eventId)).size === events.length && decisions.every((decision, index) => { const event = events[index]; return event.producer?.name === "site-contract" && event.eventType === "workflow.transition.committed" && event.schemaVersion === 2 && event.payload?.transition === `site.ir.grade-${decision.grade.toLowerCase()}` && equal(event.source, decision.irRef) && equal(event.payload.result, decision.ref) && equal(event.payload.evidenceRefs, decision.evidenceRefs) && event.scope.projectId === f.projectId && event.scope.contractId === f.contract.ref.recordId && event.attribution.actorId === decision.actorId && event.attribution.actorId === f.authority.grants.site.userId && event.attribution.organisationId === f.companies.consultant.id && event.causationId === decision.sourceCommandId; }));
  fail("site: accepted quantities bind exact A/B decision, IR, work item, unit and contract", quantities.length === 3 && decisions.filter((decision) => ["A", "B"].includes(decision.grade)).every((decision) => { const q = quantities.find((item) => equal(item.ref, decision.acceptedQuantityRef)); return q && equal(q.decisionRef, decision.ref) && equal(q.irRef, decision.irRef) && q.scope.projectId === f.projectId && q.scope.contractId === f.contract.ref.recordId && q.scope.companyId === f.companies.contractor.id && q.verifiedQuantity > 0 && q.workItemRef && q.unit; }));
  const expectedInspections = decisions.map((decision) => { const q = quantities.find((item) => equal(item.decisionRef, decision.ref)); return { grade: decision.grade, operative: ["A", "B"].includes(decision.grade), acceptedQuantity: q?.verifiedQuantity ?? null, unit: q?.unit ?? null, workItem: q?.workItemRef ?? null, warnings: decision.warnings, ncrRef: decision.linkedNcrRef ?? null }; });
  fail("site: inspection projection must derive from producer decisions", equal(f.site.inspections, expectedInspections));
  fail("site: A/B and dependent A quantities required", equal(quantities.map((item) => item.verifiedQuantity), [10, 12, 3]) && equal(decisions.map((item) => item.grade), ["A", "B", "C", "D", "A"]) && decisions[1].conditions.length > 0 && decisions[1].warnings.length > 0);
  fail("site: C correction does not automatically create NCR", decisions[2].outcomeState === "failed" && !decisions[2].linkedNcrRef && !!decisions[2].correctionIrRef && !decisions[2].acceptedQuantityRef);
  fail("site: D links one NCR and no payable quantity", decisions[3].outcomeState === "rejected" && !!decisions[3].linkedNcrRef && !decisions[3].acceptedQuantityRef);
  fail("payments: exact Site consumer/project/contract and original evidence required", f.payments.projectId === f.projectId && f.payments.contractId === f.contract.ref.recordId && evidenceEqual(f.payments.siteEvidence, decisions[0].evidenceRefs[1]) && equal(f.internalEventV2, events[0]));
  fail("payments: each claim consumes exact Site decision, quantity and original evidence with explicit prior consumption", f.payments.claims.length === 3 && f.payments.previousConsumption.length === 3 && f.payments.claims.every((claim, index) => { const decision = decisions.find((item) => equal(item.ref, claim.operativeDecisionRef)); const quantity = quantities.find((item) => equal(item.ref, claim.acceptedQuantityRef)); const consumed = f.payments.previousConsumption.find((item) => equal(item.acceptedQuantityRef, claim.acceptedQuantityRef)); return decision && quantity && consumed && equal(claim.irRef, decision.irRef) && equal(quantity.decisionRef, decision.ref) && equal(quantity.irRef, claim.irRef) && equal(claim.evidenceRefs, decision.evidenceRefs) && equal(claim.gradeConditions, decision.conditions) && claim.workItemRef === quantity.workItemRef && claim.unit === quantity.unit && claim.claimedQuantity === quantity.verifiedQuantity && Number.isFinite(consumed.consumedQuantity) && consumed.consumedQuantity >= 0 && claim.claimedQuantity + consumed.consumedQuantity <= quantity.verifiedQuantity && f.payments.quantities[index] === claim.claimedQuantity; }));
  const ipc = f.payments.ipc;
  fail("payments: IPC/QS/RE/Owner sequence derives from exact source decisions", ipc.qsCertified && ipc.reCertified && ipc.ownerApproved && activeGrant("contractorIpc", "ContractorIpcSubmitter", f.companies.contractor.id) && activeGrant("qs", "QuantitySurveyor", f.companies.consultant.id) && activeGrant("residentEngineer", "ExecutionResidentEngineer", f.companies.consultant.id) && activeGrant("payments", "OwnerCEO", f.companies.owner.id) && equal(ipc.submittedClaims, f.payments.claims.map((claim) => ({ operativeDecisionRef: claim.operativeDecisionRef, acceptedQuantityRef: claim.acceptedQuantityRef, claimedQuantity: claim.claimedQuantity }))) && equal(ipc.submission.ipcRef, ipc.ref) && ipc.submission.actorId === f.authority.grants.contractorIpc.userId && equal(ipc.qsDecision.ipcRef, ipc.ref) && ipc.qsDecision.actorId === f.authority.grants.qs.userId && equal(ipc.reDecision.ipcRef, ipc.ref) && equal(ipc.reDecision.qsRef, ipc.qsDecision.ref) && ipc.reDecision.actorId === f.authority.grants.residentEngineer.userId && equal(ipc.ownerDecision.ipcRef, ipc.ref) && equal(ipc.ownerDecision.reRef, ipc.reDecision.ref) && ipc.ownerDecision.actorId === f.authority.grants.payments.userId && ipc.ownerDecision.decision === "Approved" && Date.parse(ipc.submission.submittedAt) < Date.parse(ipc.qsDecision.certifiedAt) && Date.parse(ipc.qsDecision.certifiedAt) < Date.parse(ipc.reDecision.certifiedAt) && Date.parse(ipc.reDecision.certifiedAt) < Date.parse(ipc.ownerDecision.approvedAt));
  fail("payments: RE starts the payment clock and completed retry retains identity", f.payments.reCertification.clockOrigin === "re-certification" && equal(f.payments.reCertification.decisionRef, ipc.reDecision.ref) && f.payments.reCertification.dueClockOrigin === ipc.reDecision.certifiedAt && f.payments.reCertification.retry.commandId === ipc.reDecision.commandId && f.payments.reCertification.retry.eventId === ipc.reDecision.eventId);
  let cumulative = 0;
  const transfersValid = f.payments.bankTransfers.length === 2 && new Set(f.payments.bankTransfers.map((item) => item.id)).size === 2 && new Set(f.payments.bankTransfers.map((item) => item.reference)).size === 2 && f.payments.bankTransfers.every((transfer, index) => { cumulative += transfer.amountMinor; const installment = f.payments.installments[index]; return transfer.verified === true && transfer.amountMinor > 0 && equal(transfer.ipcRef, ipc.ref) && Date.parse(transfer.verifiedAt) > Date.parse(ipc.ownerDecision.approvedAt) && installment?.transferId === transfer.id && installment.bankVerified === true && installment.cumulativePaidMinor === cumulative && installment.balanceDueMinor === ipc.approvedPayableMinor - cumulative && installment.status === (cumulative === ipc.approvedPayableMinor ? "full" : "partial"); });
  fail("payments: verified partial/full installments only", ipc.approvedPayableMinor > 0 && transfersValid && cumulative === ipc.approvedPayableMinor);
  fail("payments: disputed penalty is nonblocking for undisputed payment", f.payments.penalty.state === "disputed" && f.payments.penalty.appliedAmountMinor === 0 && f.payments.penalty.disputedBlocksUndisputed === false);
  fail("payments: subscriptions and consultant financial ledgers remain separate", f.payments.ledgers.subscriptions !== f.payments.ledgers.consultant);
  const account = f.payments.finalAccount;
  fail("payments: agreed final account remains incomplete while balance is due", account.agreed && account.balanceDue && account.state === "not-complete" && account.ref.recordType === "final-account-version" && account.signatures.length === 2 && activeGrant("contractorDirector", "ContractorDirector", f.companies.contractor.id) && account.signatures.some((item) => item.role === "OwnerCEO" && item.actorId === f.authority.grants.payments.userId && item.companyId === f.companies.owner.id && item.businessVersion === account.ref.businessVersion) && account.signatures.some((item) => item.role === "ContractorDirector" && item.actorId === f.authority.grants.contractorDirector.userId && item.companyId === f.companies.contractor.id && item.businessVersion === account.ref.businessVersion) && account.balanceDueMinor > 0 && account.verifiedSettlementMinor === 0 && account.approvedAdjustmentMinor === 0);
  const publicText = JSON.stringify(f.publicProjection);
  fail("transport: public projection cannot disclose internal v2 pins", !/objectVersionId|checksumSha256|objectKey|bucket|token|eventV2|https?:\/\//i.test(publicText) && equal(f.publicProjection.fileVersionIds, decisions[0].evidenceRefs.map((item) => item.fileVersionId)) && equal(f.publicProjection.selectors, [f.payments.claims[0].irRef.recordId, f.payments.claims[0].acceptedQuantityRef.recordId]));
  return errors;
}

export function validatePhaseIntegration({ overrideFixture = {}, overrideTenderSource, overrideDesignSource, overridePaymentsSource, overrideContractsSource } = {}) {
  const fixture = { ...json(fixturePath), ...overrideFixture };
  try {
    const validate = schemaValidator();
    if (Object.values(validate).some((item) => !item)) return ["integration/schema: required fixture, event, or Site producer schema is missing"];
    if (!validate.fixture(fixture)) return validate.fixture.errors.map((error) => `integration/schema${error.instancePath || "/"}: ${error.message}`);
    if (!validate.event(fixture.internalEventV2)) return validate.event.errors.map((error) => `integration/event-v2${error.instancePath || "/"}: ${error.message}`);
    for (const [label, name, items] of [["decision", "siteDecision", fixture.site.producerDecisions], ["quantity", "siteQuantity", fixture.site.acceptedQuantities], ["event", "siteEvent", fixture.site.sourceEvents]]) for (const [index, item] of items.entries()) if (!validate[name](item)) return validate[name].errors.map((error) => `integration/site-${label}/${index}${error.instancePath || "/"}: ${error.message}`);
  }
  catch (error) { return [`integration/schema: ${error.message}`]; }
  const tenderStandalone = overrideTenderSource ?? json(join(root, "fixtures", "tender.fixture.json"));
  const designSource = overrideDesignSource ?? json(join(root, "fixtures", "design.fixture.json"));
  try {
    const tenderSource = connectedTenderSource(designSource, tenderStandalone);
    return [
      ...aggregateOpenApi(),
      ...validateDesign({ overrideFixture: designSource }).map((error) => `integration/design-source: ${error}`),
      ...validateTenderContracts({ overrideFixture: tenderSource }).map((error) => `integration/tender-source: ${error}`),
      ...validatePaymentsCloseoutContracts({ overrideFixture: overridePaymentsSource }).map((error) => `integration/payments-closeout: ${error}`),
      ...validateContractsPhase({ overrideFixture: overrideContractsSource }).map((error) => `integration/contracts-phase: ${error}`),
      ...semanticErrors(fixture, tenderSource, designSource),
    ];
  }
  catch (error) { return [`integration/semantic: missing or malformed source fact (${error.message})`]; }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const errors = validatePhaseIntegration();
  if (errors.length) { console.error(`Phase integration validation failed:\n- ${errors.join("\n- ")}`); process.exitCode = 1; }
  else console.log("Phase integration fixture validation passed: Tender source handoff, synthetic downstream links, and public/internal boundary are coherent.");
}

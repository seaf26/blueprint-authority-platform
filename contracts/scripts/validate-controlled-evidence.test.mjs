import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

import { evaluateFieldUseSelection, evaluatePrivateAccess, validateControlledEvidence } from "./validate-controlled-evidence.mjs";

const root = new URL("..", import.meta.url);
const json = (path) => JSON.parse(readFileSync(new URL(path, root), "utf8"));
const base = () => json("fixtures/controlled-evidence.fixture.json");
const scenario = (fixture, id) => fixture.accessScenarios.find((item) => item.id === id);
const facts = (fixture, id) => fixture.trustedFactSets.find((item) => item.id === id);
const denied = { outcome: "denied", code: "forbidden" };
function rejects(name, change, expected) {
  const fixture = base();
  change(fixture);
  assert.match(validateControlledEvidence({ overrideFixture: fixture }).join("\n"), expected, name);
}

test("Controlled Evidence publishes closed schemas and all connected synthetic outcomes", () => {
  for (const path of ["schemas/controlled-evidence.schema.json", "schemas/controlled-evidence-fixture.schema.json",
    "fixtures/controlled-evidence.fixture.json"]) assert.ok(existsSync(new URL(path, root)), path);
  const fixture = base();
  assert.equal(fixture.synthetic, true);
  assert.deepEqual(validateControlledEvidence({ overrideFixture: fixture }), []);
  assert.deepEqual(new Set(fixture.issuedManifests.map((item) => item.kind)),
    new Set(["transmittal", "tender-package", "bid", "inspection-request", "ipc"]));
  assert.ok(fixture.accessScenarios.length >= 25);
  for (const item of fixture.accessScenarios)
    assert.deepEqual(evaluatePrivateAccess(fixture, item), item.expectedResponse, item.id);
});

test("approved exact-file stream is one authenticated tuple with no bulk or storage locator output", () => {
  const openapi = readFileSync(new URL("openapi/v1.yaml", root), "utf8");
  const identityAccess = readFileSync(new URL("openapi/phases/identity-access.yaml", root), "utf8");
  const routeInventory = json("fixtures/api-route-inventory.fixture.json");
  assert.match(openapi, /\/api\/v1\/projects\/\{projectId\}\/evidence\/\{fileVersionId\}\/content:\s*\n\s+\$ref: '\.\/phases\/identity-access\.yaml#\/paths\/~1api~1v1~1projects~1\{projectId\}~1evidence~1\{fileVersionId\}~1content'/);
  assert.match(identityAccess, /\/api\/v1\/projects\/\{projectId\}\/evidence\/\{fileVersionId\}\/content:[\s\S]*?operationId: streamExactScopedEvidenceFileVersion/);
  assert.match(identityAccess, /owningRecordType[\s\S]*?owningRecordId[\s\S]*?businessVersion/);
  assert.match(identityAccess, /does not create a bulk archive,[\s\S]*?storage locator/);
  assert.ok(routeInventory.routes.some((route) => route.method === "GET" && route.uri === "api/v1/projects/{projectId}/evidence/{fileVersionId}/content" && route.name === "controlled-evidence.exact-content"));
});

test("immutable file identity, owner, scope, uploader and correction provenance reject mutations", () => {
  rejects("reused ID with other bytes", (f) => {
    const reused = structuredClone(f.fileVersions[0]);
    reused.id = "file-version:forged";
    reused.evidenceRef.checksumSha256 = "f".repeat(64);
    f.fileVersions.push(reused);
  }, /reused immutable fileVersionId/);
  rejects("reused ID with other owner", (f) => {
    const reused = structuredClone(f.fileVersions[0]);
    reused.id = "file-version:forged-owner";
    reused.evidenceRef.owningBusinessVersion.businessVersion = 2;
    f.fileVersions.push(reused);
  }, /reused immutable fileVersionId/);
  rejects("filename is required", (f) => { f.fileVersions[0].filename = ""; }, /filename/);
  rejects("file type is required", (f) => { f.fileVersions[0].mediaType = "dwg"; }, /mediaType/);
  rejects("server time is required", (f) => { delete f.fileVersions[0].serverRecordedAt; }, /serverRecordedAt/);
  rejects("wrong uploader company", (f) => { f.fileVersions[0].uploaderCompanyId = f.fileVersions[2].uploaderCompanyId; },
    /uploader\/company provenance/);
  rejects("replacement reuses object version", (f) => {
    f.fileVersions[1].evidenceRef.objectVersionId = f.fileVersions[0].evidenceRef.objectVersionId;
  }, /replacement provenance|immutable member|source version/);
  rejects("shop source design silently switches", (f) => {
    f.fileVersions.find((item) => item.id === "file-version:shop-r2").sourceDesignEvidenceRef.scope.contractId =
      "22000000-0000-0000-0000-000000000002";
  }, /exact source design pin/);
  rejects("company-only scope", (f) => { delete f.fileVersions[0].evidenceRef.scope.projectId; },
    /projectId|scope pin/);
});

test("all five issued record kinds keep complete old pins and corrections preserve original decisions", () => {
  for (const kind of ["transmittal", "tender-package", "bid", "inspection-request", "ipc"]) {
    const fixture = base();
    const issued = fixture.issuedManifests.find((item) => item.kind === kind);
    assert.equal(issued.members[0].fileVersionId, fixture.fileVersions[0].evidenceRef.fileVersionId, kind);
    const changed = structuredClone(fixture);
    changed.issuedManifests.find((item) => item.id === issued.id).members[0] =
      structuredClone(changed.fileVersions[1].evidenceRef);
    assert.match(validateControlledEvidence({ overrideFixture: changed }).join("\n"),
      /immutable member|decision\/signature|correction/, kind);
  }
  for (const change of [
    (e) => { e.scope.projectId = "20000000-0000-0000-0000-000000000002"; },
    (e) => { e.scope.contractId = "22000000-0000-0000-0000-000000000002"; },
    (e) => { e.owningBusinessVersion.recordId = "19000000-0000-4000-8000-000000000202"; },
    (e) => { e.owningBusinessVersion.businessVersion = 2; },
    (e) => { e.objectVersionId = "object.wrong"; },
    (e) => { e.checksumSha256 = "f".repeat(64); },
  ]) rejects("issued member complete pin", (f) => change(f.issuedManifests[0].members[0]), /immutable member/);
  rejects("signature cannot move to later upload", (f) => {
    f.decisionBindings.find((item) => item.kind === "signature").evidenceRefs[0] =
      structuredClone(f.fileVersions[1].evidenceRef);
  }, /decision\/signature relabels exact evidence/);
  rejects("correction cannot replace issue in place", (f) => {
    f.manifestCorrections[0].replacementManifestId = f.manifestCorrections[0].originalManifestId;
  }, /correction does not preserve distinct issue history/);
});

test("accepted current session and grant helpers join exact linked record authority", () => {
  const fixture = base();
  assert.equal(evaluatePrivateAccess(fixture, scenario(fixture, "CE-CURRENT-EXACT-SOURCE-ALLOWED")).outcome, "allowed");
  assert.equal(evaluatePrivateAccess(fixture, scenario(fixture, "CE-CONTRACTOR-OWN-SOURCE-ALLOWED")).outcome, "allowed");
  assert.deepEqual(evaluatePrivateAccess(fixture, scenario(fixture, "CE-RIVAL-CONTRACTOR-DENIED")), denied);
  for (const id of ["CE-REVOKED-GRANT-DENIED", "CE-EXPIRED-GRANT-DENIED", "CE-CACHED-DECISION-DENIED",
    "CE-INVALIDATED-SESSION-DENIED", "CE-PLATFORM-ONLY-DENIED", "CE-SEALED-BID-DENIED",
    "CE-ACTION-SEPARATION-DENIED", "CE-PARTIAL-GRANT-DENIED", "CE-STALE-RECORD-PERMISSION-DENIED",
    "CE-WRONG-RECORD-VERSION-DENIED"]) assert.deepEqual(evaluatePrivateAccess(fixture, scenario(fixture, id)), denied, id);
  const ended = base();
  facts(ended, "facts:design-consultant").readCaseId = "READ-CONSULTANT-APPOINTMENT-ENDED";
  assert.deepEqual(evaluatePrivateAccess(ended, scenario(ended, "CE-CAD-OPEN-ALLOWED")), denied);
  const missing = base();
  delete facts(missing, "facts:design-consultant").recordPermission;
  assert.deepEqual(evaluatePrivateAccess(missing, scenario(missing, "CE-CAD-RESOURCE-ALLOWED")), denied);
});

test("source, CAD, preview, download, export, resource and refresh actions stay distinct", () => {
  const fixture = base();
  for (const id of ["CE-SOURCE-VIEW-ALLOWED", "CE-CAD-OPEN-ALLOWED", "CE-CAD-RESOURCE-ALLOWED",
    "CE-CAD-REFRESH-ALLOWED", "CE-PREVIEW-RESOURCE-ALLOWED", "CE-HISTORICAL-EXPORT-ALLOWED",
    "CE-SHOP-CAD-OPEN-ALLOWED", "CE-SHOP-CAD-RESOURCE-ALLOWED"]) {
    assert.equal(evaluatePrivateAccess(fixture, scenario(fixture, id)).outcome, "allowed", id);
  }
  const later = structuredClone(fixture);
  facts(later, "facts:design-consultant").recordPermission.status = "revoked";
  assert.deepEqual(evaluatePrivateAccess(later, scenario(later, "CE-CAD-RESOURCE-ALLOWED")), denied);
  assert.deepEqual(evaluatePrivateAccess(later, scenario(later, "CE-CAD-REFRESH-ALLOWED")), denied);
  const noPreview = structuredClone(fixture);
  facts(noPreview, "facts:shop-review").recordPermission.actions = ["cad-view"];
  const response = evaluatePrivateAccess(noPreview, scenario(noPreview, "CE-SHOP-PDF-FALLBACK-ALLOWED"));
  assert.equal(response.code, "failed");
  assert.equal(response.assetId, undefined);
});

test("unknown, cross-version and malformed selectors disclose no private metadata", () => {
  const fixture = base();
  for (const id of ["CE-WRONG-ASSET-NOT-FOUND", "CE-UNKNOWN-ASSET-NOT-FOUND"])
    assert.deepEqual(evaluatePrivateAccess(fixture, scenario(fixture, id)), { outcome: "denied", code: "not-found" });
  const good = scenario(fixture, "CE-CAD-RESOURCE-ALLOWED");
  for (const patch of [
    { assetId: "../bucket/private" }, { assetId: "urn:secret" }, { providerUrn: "urn:secret" },
    { url: "https://provider.invalid/file" },
    { viewId: "view:other" }, { fileVersionId: fixture.fileVersions[1].evidenceRef.fileVersionId },
  ]) {
    const request = { ...good.request, ...patch };
    assert.deepEqual(evaluatePrivateAccess(fixture, { ...good, request }),
      { outcome: "denied", code: "not-found" });
  }
  const sourceAsDerivative = { ...good.request, assetId: "asset:source-design-r1" };
  assert.deepEqual(evaluatePrivateAccess(fixture, { ...good, request: sourceAsDerivative }),
    { outcome: "denied", code: "not-found" });
  const deniedResponse = evaluatePrivateAccess(fixture, scenario(fixture, "CE-RIVAL-CONTRACTOR-DENIED"));
  assert.deepEqual(Object.keys(deniedResponse).sort(), ["code", "outcome"]);
  rejects("denied DTO cannot carry storage path", (f) => {
    scenario(f, "CE-RIVAL-CONTRACTOR-DENIED").expectedResponse.storageKey = "private/object";
  }, /additional properties|response differs/);
});

test("conversion uses the latest exact attempt, requested view and available same-source PDF", () => {
  const fixture = base();
  assert.equal(evaluatePrivateAccess(fixture, scenario(fixture, "CE-CAD-OPEN-ALLOWED")).assetId,
    "asset:derivative-design-r1");
  assert.equal(evaluatePrivateAccess(fixture, scenario(fixture, "CE-PENDING-NO-PDF")).code, "pending");
  assert.equal(evaluatePrivateAccess(fixture, scenario(fixture, "CE-SHOP-PDF-FALLBACK-ALLOWED")).assetId,
    "asset:pdf-shop-r1");
  const shopReady = evaluatePrivateAccess(fixture, scenario(fixture, "CE-SHOP-CAD-OPEN-ALLOWED"));
  assert.equal(shopReady.assetId, "asset:derivative-shop-r2");
  assert.equal(shopReady.sourceDesignFileVersionId, fixture.fileVersions[0].evidenceRef.fileVersionId);
  assert.equal(shopReady.fieldUseEligible, true);
  rejects("wrong source result", (f) => {
    f.conversions.find((item) => item.status === "ready").sourceEvidenceRef = structuredClone(f.fileVersions[1].evidenceRef);
  }, /attempt\/source\/view|ready asset/);
  rejects("wrong requested view", (f) => {
    f.conversions.find((item) => item.status === "ready").requestedViewId = "view:other";
  }, /attempt\/source\/view|ready asset/);
  rejects("repeated terminal result", (f) => {
    const repeated = structuredClone(f.conversions.find((item) => item.status === "ready"));
    repeated.id = "conversion:repeated";
    f.conversions.push(repeated);
  }, /repeated terminal outcome/);
  const acceptedOnly = base();
  acceptedOnly.conversions = acceptedOnly.conversions.filter((item) => item.status !== "ready");
  assert.equal(evaluatePrivateAccess(acceptedOnly, scenario(acceptedOnly, "CE-CAD-OPEN-ALLOWED")).code,
    "pdf-fallback");
  const unavailablePdf = base();
  unavailablePdf.assets.find((item) => item.id === "asset:pdf-shop-r1").available = false;
  assert.equal(evaluatePrivateAccess(unavailablePdf, scenario(unavailablePdf, "CE-SHOP-PDF-FALLBACK-ALLOWED")).code,
    "failed");
  const unsupported = structuredClone(unavailablePdf);
  unsupported.conversions.find((item) => item.id === "conversion:shop-r1-failed").status = "unsupported";
  assert.equal(evaluatePrivateAccess(unsupported, scenario(unsupported, "CE-SHOP-PDF-FALLBACK-ALLOWED")).code,
    "unsupported");
  const late = base();
  const newer = structuredClone(late.conversions.find((item) => item.status === "accepted"));
  newer.id = "conversion:design-r1-new-attempt";
  newer.attemptId = "attempt:newer";
  newer.sequence = 2;
  newer.status = "pending";
  newer.reportedAt = "2026-10-23T09:59:00.000Z";
  late.conversions.push(newer);
  assert.equal(evaluatePrivateAccess(late, scenario(late, "CE-CAD-OPEN-ALLOWED")).code, "pdf-fallback");
  assert.deepEqual(evaluatePrivateAccess(late, scenario(late, "CE-CAD-RESOURCE-ALLOWED")),
    { outcome: "denied", code: "not-found" });
});

test("review viewing, unapproved-design warning and field-use decisions remain separate", () => {
  const fixture = base();
  const review = evaluatePrivateAccess(fixture, scenario(fixture, "CE-SHOP-PDF-FALLBACK-ALLOWED"));
  assert.equal(review.outcome, "allowed");
  assert.equal(review.fieldUseEligible, false);
  assert.equal(review.recordState, "revise-and-resubmit");
  assert.equal(fixture.businessRecords.find((item) => item.ref.recordId === "19000000-0000-4000-8000-000000000204").fieldUseEligible, true);
  for (const item of fixture.fieldSelectionCases)
    assert.equal(evaluateFieldUseSelection(fixture, item.fileVersionId), item.expectedEligible, item.id);
  const confirmed = fixture.shopSubmissionCases.find((item) => item.id === "CE-UNAPPROVED-DESIGN-CONFIRMED");
  assert.deepEqual([confirmed.outcome, confirmed.warningLogged, confirmed.fieldUseEligible],
    ["submitted-for-review", true, false]);
  rejects("unapproved warning cannot be dropped", (f) => {
    f.shopSubmissionCases.find((item) => item.id === "CE-UNAPPROVED-DESIGN-CONFIRMED").warningLogged = false;
  }, /review warning/);
  rejects("underlying Major blocks field use", (f) => {
    f.businessRecords.find((item) => item.ref.recordId === "19000000-0000-4000-8000-000000000201").majorCommentsOpen = true;
  }, /field-use eligibility/);
  rejects("rejected shop cannot become instruction", (f) => {
    f.businessRecords.find((item) => item.ref.recordId === "19000000-0000-4000-8000-000000000203").fieldUseEligible = true;
  }, /field-use eligibility/);
  const superseded = base();
  superseded.businessRecords.find((item) => item.ref.recordId === "19000000-0000-4000-8000-000000000204").superseded = true;
  assert.equal(evaluateFieldUseSelection(superseded, "19000000-0000-4000-8000-000000000004"), false);
  const noCad = base();
  noCad.conversions = noCad.conversions.filter((item) => item.sourceEvidenceRef.fileVersionId !== "19000000-0000-4000-8000-000000000004");
  assert.equal(evaluateFieldUseSelection(noCad, "19000000-0000-4000-8000-000000000004"), true);
});

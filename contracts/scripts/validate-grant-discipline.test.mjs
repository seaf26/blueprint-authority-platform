import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  convertLegacyDesignGrant,
  deriveDesignReadOutcome,
  findCompleteDesignGrant,
  validateGrantDiscipline,
} from "./validate-grant-discipline.mjs";
import {
  cursorFor,
  validateApiContracts,
  derivePermittedProjectIds,
  derivePermittedDesignProjectIds,
  derivePermittedDesignPage,
  validateDesignSelector,
} from "./validate-api-contracts.mjs";

const fixturePath = fileURLToPath(new URL("../fixtures/grant-discipline.fixture.json", import.meta.url));
const fixture = () => JSON.parse(readFileSync(fixturePath, "utf8"));

test("accepted Design grant vocabulary fixture derives its source facts", () => {
  assert.deepEqual(validateGrantDiscipline(), []);
  const data = fixture();
  for (const scenario of data.scenarios) {
    assert.equal(deriveDesignReadOutcome(data, scenario), scenario.expected.outcome, scenario.id);
  }
});

test("all five Design disciplines require a complete same-grant match", () => {
  const data = fixture();
  for (const discipline of ["architectural", "structural", "mep", "low-current", "civil"]) {
    const scenario = data.scenarios.find((item) => item.id === `DESIGN-${discipline.toUpperCase().replace("-", "-")}-ALLOWED`);
    assert.equal(deriveDesignReadOutcome(data, scenario), "allowed", discipline);
  }
  const incomplete = fixture();
  incomplete.snapshots.find((item) => item.id === "SNAP-DESIGN-ALL").grantIds = ["30000000-0000-4000-8000-000000000001"];
  assert.equal(deriveDesignReadOutcome(incomplete, incomplete.scenarios.find((item) => item.id === "DESIGN-STRUCTURAL-ALLOWED")), "denied");
  // One grant has the requested project and the other has the requested discipline.
  // Their fields cannot be assembled into authority for MEP on the first project.
  incomplete.snapshots.find((item) => item.id === "SNAP-DESIGN-ALL").grantIds = ["30000000-0000-4000-8000-000000000001", "30000000-0000-4000-8000-000000000010"];
  assert.equal(findCompleteDesignGrant(incomplete, { principalId: incomplete.principals[0].id, snapshotId: "SNAP-DESIGN-ALL" }, { action: "design.workspace.read", projectId: incomplete.projects[0].id, discipline: "mep", recordState: "submitted" }), undefined);
});

test("Owner and Consultant reads require their own current relationship facts", () => {
  const data = fixture();
  const ownerCase = data.scenarios.find((item) => item.id === "DESIGN-OWNER-MEP-ALLOWED");
  const consultantCase = data.scenarios.find((item) => item.id === "DESIGN-MEP-ALLOWED");
  assert.equal(deriveDesignReadOutcome(data, ownerCase), "allowed");
  assert.equal(deriveDesignReadOutcome(data, consultantCase), "allowed");
  const withoutAppointment = structuredClone(data);
  withoutAppointment.designAppointments = [];
  assert.equal(deriveDesignReadOutcome(withoutAppointment, consultantCase), "denied");
  assert.equal(deriveDesignReadOutcome(withoutAppointment, ownerCase), "allowed");
  const stale = structuredClone(data);
  stale.snapshots.find((item) => item.id === "SNAP-DESIGN-ALL").projectionGeneration -= 1;
  assert.equal(deriveDesignReadOutcome(stale, consultantCase), "denied");
  const inactive = structuredClone(data);
  inactive.principals.find((item) => item.id === consultantCase.authority.principalId).status = "inactive";
  assert.equal(deriveDesignReadOutcome(inactive, consultantCase), "denied");
  const restrictedState = structuredClone(data);
  restrictedState.grants.find((item) => item.id === "30000000-0000-4000-8000-000000000003").restrictions.recordStates = ["submitted"];
  assert.equal(deriveDesignReadOutcome(restrictedState, { ...consultantCase, request: { ...consultantCase.request, recordState: "approved" } }), "denied");
});

test("legacy conversion is lossless for supported Design values and fails unsupported arrays whole", () => {
  const data = fixture();
  for (const [id, disciplines] of [["LEGACY-ARCHITECTURAL", ["architectural"]], ["LEGACY-STRUCTURAL", ["structural"]], ["LEGACY-BOTH", ["architectural", "structural"]]]) {
    const base = structuredClone(data.legacyConversionCases.find((item) => item.id === id).legacyGrant);
    const converted = convertLegacyDesignGrant(base);
    assert.equal(converted.ok, true, id);
    assert.deepEqual(converted.grant.context, { phase: "Design", designDisciplines: disciplines }, id);
    assert.deepEqual(converted.grant.restrictions, { recordStates: base.restrictions.recordStates }, id);
    for (const [key, value] of Object.entries(base)) if (key !== "restrictions") assert.deepEqual(converted.grant[key], value, `${id}/${key}`);
  }

  for (const id of ["LEGACY-MECHANICAL", "LEGACY-ELECTRICAL", "LEGACY-PLUMBING", "LEGACY-WILDCARD", "LEGACY-MIXED"]) {
    assert.deepEqual(convertLegacyDesignGrant(data.legacyConversionCases.find((item) => item.id === id).legacyGrant), { ok: false, reason: "unsupported-legacy-design-grant" }, id);
  }
  const malformed = structuredClone(data.legacyConversionCases.find((item) => item.id === "LEGACY-ARCHITECTURAL").legacyGrant);
  delete malformed.restrictions.recordStates;
  assert.deepEqual(convertLegacyDesignGrant(malformed), { ok: false, reason: "unsupported-legacy-design-grant" });
});

test("Plumbing stays MEP metadata and cannot become a grant selector", () => {
  const data = fixture();
  data.taxonomy.disciplines = [...data.taxonomy.disciplines, "plumbing"];
  assert.ok(validateGrantDiscipline({ overrideFixture: data }).some((error) => error.includes("disciplines")));
  const invalidGrant = fixture();
  invalidGrant.grants[0].context.designDisciplines = ["plumbing"];
  assert.ok(validateGrantDiscipline({ overrideFixture: invalidGrant }).some((error) => error.includes("designDisciplines")));
  const scenario = data.scenarios.find((item) => item.id === "DESIGN-MEP-ALLOWED");
  assert.equal(deriveDesignReadOutcome(data, { ...scenario, request: { ...scenario.request, discipline: "plumbing" } }), "denied");
});

test("Design project selectors use the same complete grant predicate and bind cursors", () => {
  const data = fixture();
  const authority = { principalId: "10000000-0000-4000-8000-000000000001", snapshotId: "SNAP-DESIGN-ALL" };
  const mep = { phase: "Design", design_discipline: "mep", page_size: 1 };
  assert.deepEqual(validateDesignSelector(mep), []);
  assert.deepEqual(derivePermittedDesignProjectIds(data, authority, mep), ["20000000-0000-4000-8000-000000000001", "20000000-0000-4000-8000-000000000003"]);
  assert.deepEqual(derivePermittedProjectIds(data, authority, mep), ["20000000-0000-4000-8000-000000000001", "20000000-0000-4000-8000-000000000003"]);
  assert.deepEqual(derivePermittedDesignProjectIds(data, authority, { phase: "Design", design_discipline: "structural" }), ["20000000-0000-4000-8000-000000000001"]);
  assert.deepEqual(validateDesignSelector({ phase: "Tender", design_discipline: "mep" }), ["design_discipline requires phase=Design"]);
  assert.deepEqual(validateDesignSelector({ phase: "Design", discipline: "Architectural", design_discipline: "mep" }), ["design_discipline cannot be combined with discipline"]);
  assert.deepEqual(validateDesignSelector({ phase: "Design", design_discipline: "ALL_DISCIPLINES" }), ["design_discipline must be an approved Design discipline"]);
  const cursor = cursorFor(authority.principalId, mep, 1, "20000000-0000-4000-8000-000000000001");
  assert.equal(derivePermittedDesignPage(data, authority, mep).page.next_cursor, cursor);
  assert.deepEqual(derivePermittedDesignPage(data, authority, { ...mep, cursor }).data.map((item) => item.id), ["20000000-0000-4000-8000-000000000003"]);
  assert.ok(derivePermittedDesignPage(data, authority, { ...mep, design_discipline: "civil", cursor }).error);
  const afterRevocation = structuredClone(data);
  afterRevocation.grants.find((item) => item.id === "30000000-0000-4000-8000-000000000010").status = "revoked";
  afterRevocation.projectionGeneration = 2;
  afterRevocation.snapshots.find((item) => item.id === authority.snapshotId).projectionGeneration = 2;
  assert.deepEqual(derivePermittedDesignPage(afterRevocation, authority, { ...mep, cursor }).data, []);
});

test("additive HTTP cases validate against OpenAPI and current Design facts", () => {
  assert.deepEqual(validateApiContracts(), []);
  const data = fixture();
  const secondPage = data.apiCases.find((item) => item.id === "API-DESIGN-LIST-CONSULTANT-SECOND");
  secondPage.response.body.data = [{ ...secondPage.response.body.data[0], id: data.projects[1].id }];
  assert.ok(validateApiContracts({ overrideDesignFixture: { apiCases: data.apiCases } }).some((error) => error.includes("Design project list differs")));
  const denied = fixture();
  const detail = denied.apiCases.find((item) => item.id === "API-DESIGN-DETAIL-WRONG-DISCIPLINE");
  detail.response = structuredClone(denied.apiCases.find((item) => item.id === "API-DESIGN-DETAIL-CONSULTANT").response);
  assert.ok(validateApiContracts({ overrideDesignFixture: { apiCases: denied.apiCases } }).some((error) => error.includes("inaccessible Design detail must use safe 404")));
  assert.ok(validateApiContracts({ overrideDocument: (document) => {
    const operation = document.paths["/api/v1/projects/{projectId}"].get;
    operation.parameters = operation.parameters.filter((parameter) => parameter.name !== "design_discipline");
    return document;
  } }).some((error) => error.includes("must expose the closed Design discipline selector")));
});

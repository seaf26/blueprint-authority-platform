import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  convertLegacyDesignGrant,
  deriveDesignReadOutcome,
  validateGrantDiscipline,
} from "./validate-grant-discipline.mjs";
import {
  cursorFor,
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
});

test("legacy conversion is lossless only for single Architectural or Structural Design grants", () => {
  const data = fixture();
  for (const [id, discipline] of [["LEGACY-ARCHITECTURAL", "architectural"], ["LEGACY-STRUCTURAL", "structural"]]) {
    const base = structuredClone(data.legacyConversionCases.find((item) => item.id === id).legacyGrant);
    const converted = convertLegacyDesignGrant(base);
    assert.equal(converted.ok, true, id);
    assert.deepEqual(converted.grant.context, { phase: "Design", designDisciplines: [discipline] }, id);
    assert.deepEqual(converted.grant.restrictions, { recordStates: base.restrictions.recordStates }, id);
    for (const [key, value] of Object.entries(base)) if (key !== "restrictions") assert.deepEqual(converted.grant[key], value, `${id}/${key}`);
  }

  for (const id of ["LEGACY-MECHANICAL", "LEGACY-PLUMBING", "LEGACY-WILDCARD", "LEGACY-MIXED"]) {
    assert.deepEqual(convertLegacyDesignGrant(data.legacyConversionCases.find((item) => item.id === id).legacyGrant), { ok: false, reason: "unsupported-legacy-design-grant" }, id);
  }
});

test("Plumbing stays MEP metadata and cannot become a grant selector", () => {
  const data = fixture();
  data.taxonomy.disciplines = [...data.taxonomy.disciplines, "plumbing"];
  assert.ok(validateGrantDiscipline({ overrideFixture: data }).some((error) => error.includes("disciplines")));
  const invalidGrant = fixture();
  invalidGrant.grants[0].context.designDisciplines = ["plumbing"];
  assert.ok(validateGrantDiscipline({ overrideFixture: invalidGrant }).some((error) => error.includes("designDisciplines")));
});

test("Design project selectors use the same complete grant predicate and bind cursors", () => {
  const data = fixture();
  const authority = { principalId: "10000000-0000-4000-8000-000000000001", snapshotId: "SNAP-DESIGN-ALL" };
  const mep = { phase: "Design", design_discipline: "mep", page_size: 1 };
  assert.deepEqual(validateDesignSelector(mep), []);
  assert.deepEqual(derivePermittedDesignProjectIds(data, authority, mep), ["20000000-0000-4000-8000-000000000001"]);
  assert.deepEqual(derivePermittedProjectIds(data, authority, mep), ["20000000-0000-4000-8000-000000000001"]);
  assert.deepEqual(derivePermittedDesignProjectIds(data, authority, { phase: "Design", design_discipline: "structural" }), ["20000000-0000-4000-8000-000000000001"]);
  assert.deepEqual(validateDesignSelector({ phase: "Tender", design_discipline: "mep" }), ["design_discipline requires phase=Design"]);
  assert.deepEqual(validateDesignSelector({ phase: "Design", discipline: "Architectural", design_discipline: "mep" }), ["design_discipline cannot be combined with discipline"]);
  assert.deepEqual(validateDesignSelector({ phase: "Design", design_discipline: "ALL_DISCIPLINES" }), ["design_discipline must be an approved Design discipline"]);
  const cursor = cursorFor(authority.principalId, mep, 1, "20000000-0000-4000-8000-000000000001");
  assert.ok(derivePermittedDesignPage(data, authority, { ...mep, cursor }).data.length === 0);
  assert.ok(derivePermittedDesignPage(data, authority, { ...mep, design_discipline: "civil", cursor }).error);
  data.snapshots.find((item) => item.id === authority.snapshotId).grantIds = [];
  assert.deepEqual(derivePermittedDesignPage(data, authority, { ...mep, cursor }).data, []);
});

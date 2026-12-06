import {
  areaInputValue,
  formatArea,
  formatBudget,
  moneyInputValue,
  parseAreaInput,
  parseMoneyInput,
  parseProjectProfile,
  profileRequest,
} from "../src/app/(main)/dashboard/projects/[projectId]/project-profile.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const project = "72000000-0000-4000-8000-000000000001";
const answer = (overrides = {}) => ({
  project_id: project,
  profile_version: 2,
  project_type: "healthcare",
  location: "New Cairo",
  budget_visible: true,
  budget: { amount_minor: 125_000_000_000, currency: "EGP" },
  site_area_m2: 18500,
  gfa_m2: 124500.5,
  can_edit: true,
  ...overrides,
});

test("the profile answer is kept only when it matches the API's promise", () => {
  assert.deepEqual(parseProjectProfile(answer(), project.toUpperCase()), {
    version: 2,
    type: "healthcare",
    location: "New Cairo",
    budgetVisible: true,
    budget: { minor: 125_000_000_000, currency: "EGP" },
    siteArea: 18500,
    gfa: 124500.5,
    canEdit: true,
  });
  const outsider = parseProjectProfile(answer({ budget_visible: false, budget: null, can_edit: false }), project);
  assert.equal(outsider.budget, null);
  assert.equal(outsider.budgetVisible, false);
  // A budget must never arrive for someone it is hidden from.
  assert.equal(parseProjectProfile(answer({ budget_visible: false }), project), null);
  assert.equal(parseProjectProfile(answer({ project_type: "castle" }), project), null);
  assert.equal(parseProjectProfile(answer({ gfa_m2: 0 }), project), null);
  assert.equal(parseProjectProfile(answer({ project_id: "72000000-0000-4000-8000-000000000002" }), project), null);
});

test("areas and budgets typed in either language become numbers, or are refused", () => {
  assert.equal(parseAreaInput(""), null);
  assert.equal(parseAreaInput("124,500.5"), 124500.5);
  assert.equal(parseAreaInput("١٢٤٥٠٠٫٥"), 124500.5);
  assert.equal(parseAreaInput("0"), undefined);
  assert.equal(parseAreaInput("12.345"), undefined);
  assert.equal(parseAreaInput("-5"), undefined);
  assert.equal(parseMoneyInput(""), null);
  assert.equal(parseMoneyInput("1,250,000,000"), 125_000_000_000);
  assert.equal(parseMoneyInput("10.5"), 1050);
  assert.equal(parseMoneyInput("١٠٫٥"), 1050);
  assert.equal(parseMoneyInput("10.555"), undefined);
  assert.equal(parseMoneyInput("abc"), undefined);
});

test("form values round-trip and display in both languages", () => {
  assert.equal(moneyInputValue(125_000_000_000), "1250000000");
  assert.equal(moneyInputValue(1050), "10.50");
  assert.equal(moneyInputValue(null), "");
  assert.equal(areaInputValue(124500.5), "124500.5");
  assert.equal(formatArea(124500, "en"), "124,500 m²");
  assert.equal(formatArea(124500, "ar"), "١٢٤٬٥٠٠ m²");
  assert.equal(formatBudget(125_000_000_000, "EGP", "en"), "1,250,000,000 EGP");
  assert.equal(formatBudget(1050, "EGP", "en"), "10.50 EGP");
});

test("the save request sends every field, with null for empty ones", () => {
  assert.deepEqual(
    profileRequest(3, { type: "", location: "  ", budgetMinor: null, currency: "EGP", siteArea: null, gfa: 10 }),
    { expected_profile_version: 3, project_type: null, location: null, budget: null, site_area_m2: null, gfa_m2: 10 },
  );
  assert.deepEqual(
    profileRequest(1, {
      type: "commercial",
      location: " Giza ",
      budgetMinor: 500,
      currency: "EGP",
      siteArea: 1,
      gfa: null,
    }).budget,
    { amount_minor: 500, currency: "EGP" },
  );
});

test("the project page reads the profile and the save route only forwards known fields", async () => {
  const page = await readFile(
    new URL("../src/app/(main)/dashboard/projects/[projectId]/page.tsx", import.meta.url),
    "utf8",
  );
  const route = await readFile(
    new URL("../src/app/api/projects/[projectId]/profile/route.ts", import.meta.url),
    "utf8",
  );
  assert.match(page, /\/profile`\)/);
  assert.match(page, /<ProjectProfileCard/);
  assert.match(route, /sessionCommand\(/);
  assert.match(route, /"PUT",\n\s*\);/);
  for (const key of ["expected_profile_version", "project_type", "location", "budget", "site_area_m2", "gfa_m2"]) {
    assert.match(route, new RegExp(`${key}: \\{`));
  }
});

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const panel = readFileSync(new URL("../src/app/(main)/dashboard/projects/[projectId]/design/design-team-panel.tsx", import.meta.url), "utf8");
const page = readFileSync(new URL("../src/app/(main)/dashboard/projects/[projectId]/design/page.tsx", import.meta.url), "utf8");
const leadRoute = readFileSync(new URL("../src/app/api/design/projects/[projectId]/disciplines/[discipline]/lead/route.ts", import.meta.url), "utf8");
const candidatesRoute = readFileSync(new URL("../src/app/api/design/projects/[projectId]/disciplines/lead-candidates/route.ts", import.meta.url), "utf8");
const copy = readFileSync(new URL("../src/lib/i18n/onboarding-copy.ts", import.meta.url), "utf8");

test("the design team panel assigns leads through the same-origin, CSRF-protected route and the API decides", () => {
  assert.match(leadRoute, /sessionCommand\(/);
  assert.match(leadRoute, /"PUT"/);
  assert.match(leadRoute, /expected_record_version/);
  assert.match(candidatesRoute, /lead-candidates/);
  assert.match(panel, /X-CSRF-Token/);
  assert.match(panel, /crypto\.randomUUID\(\)/);
  assert.match(panel, /expected_record_version: row\?\.record_version \?\? 0/);
  assert.match(panel, /router\.refresh\(\)/);
  assert.match(page, /design\/disciplines\/lead-candidates/);
  assert.match(page, /<DesignTeamPanel/);
});

test("the design team wording exists in English and Arabic for every discipline", () => {
  const sections = copy.split("designTeam: {").slice(1).map((part) => part.slice(0, part.indexOf("\n  },")));
  assert.equal(sections.length, 2);
  for (const section of sections) {
    for (const key of ["architectural", "structural", "mep", '"low-current"', "civil", "assign:", "noLead:", "notEligible:"]) assert.ok(section.includes(key), `missing ${key}`);
  }
});

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const form = readFileSync(new URL("../src/app/(main)/dashboard/access/give-role-form.tsx", import.meta.url), "utf8");
const page = readFileSync(new URL("../src/app/(main)/dashboard/access/page.tsx", import.meta.url), "utf8");
const workspace = readFileSync(new URL("../src/app/(main)/dashboard/access/access-administration-workspace.tsx", import.meta.url), "utf8");
const optionsRoute = readFileSync(new URL("../src/app/api/company/role-assignment-options/route.ts", import.meta.url), "utf8");
const copy = readFileSync(new URL("../src/lib/i18n/onboarding-copy.ts", import.meta.url), "utf8");
const catalogue = readFileSync(new URL("../../api/app/Modules/IdentityAccess/Authorisation/ScopedGrantRoleCatalogue.php", import.meta.url), "utf8");

test("the simple role screen chooses people, roles and places from lists and sends the ready-made permissions", () => {
  assert.match(optionsRoute, /\/api\/v1\/company\/role-assignment-options/);
  assert.match(page, /role-assignment-options/);
  assert.match(form, /fetch\("\/api\/access-grants"/);
  assert.match(form, /crypto\.randomUUID\(\)/);
  assert.match(form, /permissionIds/);
  // Ready-made restrictions, except that a site engineer's role names the disciplines they inspect (12 Dec 2026).
  assert.match(form, /: options\.restrictions,/);
  assert.match(form, /SITE_ENGINEER_ROLE = "execution-site-engineer"/);
  assert.match(form, /disciplines: SITE_DISCIPLINES\.filter/);
  assert.match(form, /copy\.disciplinesMissing/);
  // Nothing the administrator types decides who, what or where: only lists, an end date and a note.
  assert.doesNotMatch(form, /name="target_account_id"|name="role_id"|name="permission_ids"/);
  assert.match(workspace, /<details/);
});

test("every role offered on the screen has an English and an Arabic name", () => {
  const roleIds = [...catalogue.matchAll(/^ {8}'((?:owner|consultant|design|contractor|execution)-[a-z-]+)' => \[$/gm)].map((match) => match[1]).filter((roleId) => roleId !== "owner-administrator"); // protected: never offered
  assert.ok(roleIds.length > 10);
  const sections = copy.split("roleNames: {").slice(1).map((part) => part.slice(0, part.indexOf("},")));
  assert.equal(sections.length, 2);
  for (const section of sections) {
    for (const roleId of roleIds) assert.ok(section.includes(`"${roleId}":`), `missing a name for ${roleId}`);
  }
});

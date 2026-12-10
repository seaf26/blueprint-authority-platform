import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("the place bar's contract menu reads the scoped project-contract list and keeps the current page", async () => {
  // Owner pick 9 Dec 2026: the contract is switched from the header place bar, not from a row on the page.
  const [route, hook, bar, layout] = await Promise.all([
    read("../src/app/api/projects/[projectId]/contracts/route.ts"),
    read("../src/app/(main)/dashboard/_components/use-project-contracts.ts"),
    read("../src/app/(main)/dashboard/_components/header/place-bar.tsx"),
    read("../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/layout.tsx"),
  ]);
  assert.match(route, /projectContracts\(handle, projectId\)/);
  assert.match(route, /result\.contracts\.map\(\(\{ id, state \}\) => \(\{ id, state \}\)\)/);
  assert.match(hook, /fetch\(`\/api\/projects\/\$\{encodeURIComponent\(projectId\)\}\/contracts`/);
  assert.match(bar, /pathname\.replace\(segment, `\/contracts\/\$\{encodeURIComponent\(id\)\}`\)/);
  assert.match(bar, /query\.set\("contractId", id\);/);
  assert.match(bar, /copy\.contractsForProject/);
  assert.doesNotMatch(layout, /ContractContextSwitcher/);
});

test("the place bar's project menu uses only the current permitted-project projection", async () => {
  const [layout, bar] = await Promise.all([
    read("../src/app/(main)/dashboard/layout.tsx"),
    read("../src/app/(main)/dashboard/_components/header/place-bar.tsx"),
  ]);
  assert.match(layout, /permittedProjects\(sessionHandle\)/);
  assert.match(layout, /<PlaceBar\s+locale=\{locale\}\s+projects=\{pickerProjects\}/);
  assert.match(bar, /project\.id === current\?\.id/);
  assert.match(bar, /viewAllProjects/);
});


test("project and contract context controls have English and Arabic labels", async () => {
  const locale = await read("../src/lib/i18n/dashboard-locale.ts");

  for (const label of ["chooseProject", "viewAllProjects", "contractsForProject", "chooseContract", "contractContext"]) {
    assert.equal((locale.match(new RegExp(`${label}:`, "g")) ?? []).length, 2, `${label} needs EN and AR copy`);
  }
});

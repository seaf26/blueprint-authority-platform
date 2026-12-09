import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("dashboard project switcher uses only the current permitted-project projection", async () => {
  const [layout, switcher] = await Promise.all([
    read("../src/app/(main)/dashboard/layout.tsx"),
    read("../src/app/(main)/dashboard/_components/header/project-context-switcher.tsx"),
  ]);

  assert.match(layout, /permittedProjects\(sessionHandle\)/);
  assert.match(layout, /permittedProjectList\.status === "ready" \? permittedProjectList\.projects : \[\]/);
  // The open project, or the one chosen last (owner report 2026-12-09; see project-picker-memory.test.mjs).
  assert.match(switcher, /useWorkContext\(\)\.projectId/);
  assert.match(switcher, /project\.id === activeProjectId/);
  assert.match(switcher, /\/dashboard\/projects\/\$\{encodeURIComponent\(project\.id\)\}/);
  assert.match(switcher, /viewAllProjects/);
});

test("contract switcher is populated from the scoped project-contract read and preserves the current workflow path", async () => {
  const [layout, switcher] = await Promise.all([
    read("../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/layout.tsx"),
    read("../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/contract-context-switcher.tsx"),
  ]);

  assert.match(layout, /projectContracts\(handle, projectId\)/);
  assert.match(layout, /contracts\.find\(\(contract\) => contract\.id === contractId\)/);
  assert.match(layout, /contracts=\{contracts\.map\(\(\{ id \}\) => id\)\}/);
  assert.match(switcher, /const downstreamPath = pathname\.slice/);
  assert.match(switcher, /useSearchParams\(\)/);
  assert.match(switcher, /const destinationSuffix = `\$\{downstreamPath\}.*query/);
  assert.match(switcher, /\/contracts\/\$\{encodeURIComponent\(id\)\}\$\{destinationSuffix\}/);
  assert.match(switcher, /copy\.contractsForProject/);
});

test("project and contract context controls have English and Arabic labels", async () => {
  const locale = await read("../src/lib/i18n/dashboard-locale.ts");

  for (const label of ["chooseProject", "viewAllProjects", "contractsForProject", "chooseContract", "contractContext"]) {
    assert.equal((locale.match(new RegExp(`${label}:`, "g")) ?? []).length, 2, `${label} needs EN and AR copy`);
  }
});

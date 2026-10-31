import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const localeFile = new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url);
const workspaceFile = new URL(
  "../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/team/site-team-workspace.tsx",
  import.meta.url,
);
const pageFile = new URL(
  "../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/team/page.tsx",
  import.meta.url,
);

test("Site team workspace supports English and Arabic localized copy", async () => {
  const locale = await readFile(localeFile, "utf8");
  const page = await readFile(pageFile, "utf8");
  const workspace = await readFile(workspaceFile, "utf8");

  assert.match(locale, /siteTeam:\s*\{/);
  assert.match(locale, /en:\s*\{[\s\S]*?siteTeam:\s*\{/);
  assert.match(locale, /ar:\s*\{[\s\S]*?siteTeam:\s*\{/);
  assert.match(page, /resolveDashboardLocale/);
  assert.match(page, /locale=\{locale\}/);
  assert.match(page, /dir=\{locale === "ar" \? "rtl" : "ltr"\}/);
  assert.match(workspace, /dashboardMessages\[locale\]\.siteTeam/);
  assert.match(workspace, /copy\.commencementGate/);
  assert.match(workspace, /copy\.changeReplacement/);
});

test("Consultant CV preview stays in the authenticated page and does not open a new tab", async () => {
  const workspace = await readFile(workspaceFile, "utf8");
  const downloadRoute = await readFile(
    new URL("../src/app/api/contracts/[contractId]/site-team-changes/[changeId]/cv/route.ts", import.meta.url),
    "utf8",
  );

  assert.match(workspace, /DialogContent/);
  assert.match(workspace, /dir=\{locale === "ar" \? "rtl" : "ltr"\}/);
  assert.match(workspace, /aria-label=\{copy\.closePreview\}/);
  assert.match(workspace, /<iframe[\s\S]*src=\{cvPreview\.url\}/);
  assert.match(workspace, /URL\.createObjectURL/);
  assert.match(workspace, /URL\.revokeObjectURL/);
  assert.doesNotMatch(workspace, /target="_blank"/);
  assert.match(downloadRoute, /downloadSiteTeamCv\(handle, contractId, changeId\)/);
  assert.match(downloadRoute, /Cache-Control.*private, no-store/);
});

test("Site team UI reports proposal and decision states accessibly", async () => {
  const workspace = await readFile(workspaceFile, "utf8");
  assert.match(workspace, /aria-live="polite"/);
  assert.match(workspace, /copy\.statePending/);
  assert.match(workspace, /copy\.stateApproved/);
  assert.match(workspace, /copy\.stateRejected/);
});

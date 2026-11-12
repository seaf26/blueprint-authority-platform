import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const root = new URL("../src/", import.meta.url);

test("Owner CEO Design queue stays project scoped and opens exact revision history", async () => {
  const [page, dashboard, bff, declarations, apiRoute, openapi, inventory, revisionPage, decisionControls, adapter] = await Promise.all([
    readFile(new URL("app/(main)/dashboard/projects/[projectId]/design/revision-decisions/page.tsx", root), "utf8"),
    readFile(new URL("app/(main)/dashboard/projects/[projectId]/design/page.tsx", root), "utf8"),
    readFile(new URL("server/auth/bff.ts", root), "utf8"),
    readFile(new URL("server/auth/dashboard-data.d.mts", root), "utf8"),
    readFile(new URL("../../../contracts/openapi/phases/design.yaml", import.meta.url), "utf8"),
    readFile(new URL("../../../contracts/openapi/v1.yaml", import.meta.url), "utf8"),
    readFile(new URL("../../../contracts/fixtures/api-route-inventory.fixture.json", import.meta.url), "utf8"),
    readFile(new URL("app/(main)/dashboard/projects/[projectId]/design/drawings/[drawingId]/revisions/page.tsx", root), "utf8"),
    readFile(new URL("app/(main)/dashboard/projects/[projectId]/design/drawings/[drawingId]/revisions/decision-controls.tsx", root), "utf8"),
    readFile(new URL("server/auth/dashboard-data.mjs", root), "utf8"),
  ]);

  assert.match(page, /projectDesignCeoDecisionQueue\(handle, projectId\)/);
  assert.match(page, /item\.businessVersion/);
  assert.match(page, /item\.concurrencyVersion/);
  assert.match(page, /design\/drawings\/\$\{encodeURIComponent\(item\.drawingId\)\}\/revisions#revision-\$\{encodeURIComponent\(item\.revisionId\)\}/);
  assert.match(dashboard, /ceoDecisionQueue\.status === "ready"/);
  assert.match(bff, /design\/revision-decision-queue/);
  assert.match(declarations, /ProjectDesignCeoDecisionQueueItem/);
  assert.match(revisionPage, /canApproveCeo=\{revision\.canApproveCeo\}/);
  assert.match(revisionPage, /canRejectCeo=\{revision\.canRejectCeo\}/);
  assert.match(decisionControls, /canApproveCeo \? <Button/);
  assert.match(decisionControls, /canRejectCeo \? <Button/);
  assert.match(adapter, /signoff\.source_business_version \+ 1 !== item\.business_version/);
  assert.match(adapter, /item\.status !== "pending-ceo-approval"/);
  assert.match(apiRoute, /revision-decision-queue/);
  assert.match(apiRoute, /DesignCeoDecisionQueueEnvelope/);
  assert.match(openapi, /revision-decision-queue/);
  assert.match(inventory, /design\.revisions\.ceo-queue/);
  assert.doesNotMatch(page, /fileVersionId|storageKey|objectVersion|checksum/i);
});

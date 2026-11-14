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
  assert.match(page, /Intl\.RelativeTimeFormat\(locale === "ar" \? "ar-EG" : "en-GB"/);
  assert.match(page, /!Number\.isFinite\(signedOffAt\) \|\| elapsedSeconds < 0\) return null/);
  assert.match(page, /elapsedAge\(item\.technicalSignoff\.recordedAt\)/);
  assert.match(page, /<time dateTime=\{item\.technicalSignoff\.recordedAt\}/);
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

test("CEO signer overlap remains visible without actions while distinct CEO capabilities pass through", async () => {
  const adapter = await readFile(new URL("../src/server/auth/dashboard-data.mjs", import.meta.url), "utf8");
  const queuePage = await readFile(new URL("../src/app/(main)/dashboard/projects/[projectId]/design/revision-decisions/page.tsx", root), "utf8");
  const decisionControls = await readFile(new URL("../src/app/(main)/dashboard/projects/[projectId]/design/drawings/[drawingId]/revisions/decision-controls.tsx", root), "utf8");

  assert.match(adapter, /typeof item\.can_approve !== "boolean" \|\| typeof item\.can_reject !== "boolean"/);
  assert.match(adapter, /canApprove: item\.can_approve, canReject: item\.can_reject/);
  assert.doesNotMatch(adapter, /!item\.can_approve && !item\.can_reject/);
  assert.match(queuePage, /item\.canApprove \? <Badge/);
  assert.match(queuePage, /item\.canReject \? <Badge/);
  assert.match(decisionControls, /if \(!canApproveCeo && !canRejectCeo\) return/);
  assert.match(decisionControls, /canApproveCeo \? <Button/);
  assert.match(decisionControls, /canRejectCeo \? <Button/);
});

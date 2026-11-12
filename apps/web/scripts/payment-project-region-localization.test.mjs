import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/", import.meta.url);
const pagePath = new URL("page.tsx", root);
const timestampViews = [
  "contractor-ipc-claim-history.tsx",
  "re-ipc-certification-queue.tsx",
  "re-ipc-certification-history.tsx",
  "qs-ipc-certification-queue.tsx",
  "qs-ipc-decision-history.tsx",
  "payment-ipc-status-history.tsx",
  "owner-ipc-instruction-queue.tsx",
  "owner-ipc-quantity-disputes.tsx",
];

test("Payments uses the permitted project's configured locale and timezone", async () => {
  const page = await readFile(pagePath, "utf8");
  assert.match(page, /permittedProjectDetails\(handle, projectId\)/);
  assert.match(page, /project\.project\.settings\.uiLocale/);
  assert.match(page, /project\.project\.settings\.timezone/);
  assert.match(page, /timeZone=\{timeZone\}/);
  for (const component of [
    "ContractorIpcClaimHistory",
    "QsIpcCertificationQueue",
    "QsIpcDecisionHistory",
    "ReIpcCertificationQueue",
    "ReIpcCertificationHistory",
    "OwnerIpcInstructionQueue",
    "OwnerIpcQuantityDisputes",
    "PaymentIpcStatusHistory",
  ]) {
    assert.match(page, new RegExp(`<${component}[^>]*timeZone=\\{timeZone\\}`));
  }
});

test("Payment histories and decisions format event times in the project timezone", async () => {
  for (const filename of timestampViews) {
    const source = await readFile(new URL(filename, root), "utf8");
    assert.match(source, /formatProjectDateTime\(/, filename);
    assert.match(source, /timeZone/, filename);
  }
});

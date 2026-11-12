import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const routeFiles = [
  "../src/app/api/contracts/[contractId]/payment-ipc-claims/route.ts",
  "../src/app/api/contracts/[contractId]/payment-ipc-claims/[claimId]/owner-approve/route.ts",
  "../src/app/api/contracts/[contractId]/payment-ipc-claims/[claimId]/qs-certify/route.ts",
  "../src/app/api/contracts/[contractId]/payment-ipc-claims/[claimId]/re-certify/route.ts",
  "../src/app/api/contracts/[contractId]/payment-ipc-claims/[claimId]/lines/[lineId]/qs-evidence/route.ts",
  "../src/app/api/contracts/[contractId]/payment-ipc-quantity-disputes/route.ts",
  "../src/app/api/contracts/[contractId]/payment-ipc-quantity-disputes/[disputeId]/[action]/route.ts",
  "../src/app/api/contracts/[contractId]/payment-ipc-quantity-disputes/[disputeId]/re-evidence/route.ts",
].map((path) => new URL(path, import.meta.url));

const paymentDirectory = "../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/";
const mutationPanels = [
  "contractor-ipc-claims.tsx",
  "contractor-ipc-quantity-disputes.tsx",
  "qs-ipc-certification-queue.tsx",
  "re-ipc-certification-queue.tsx",
  "re-ipc-quantity-disputes.tsx",
  "owner-ipc-instruction-queue.tsx",
  "owner-ipc-quantity-disputes.tsx",
].map((name) => new URL(`${paymentDirectory}${name}`, import.meta.url));

test("Payment mutation BFF routes preserve the explicit subscription-required result", async () => {
  const sources = await Promise.all(routeFiles.map((path) => readFile(path, "utf8")));
  for (const source of sources) assert.match(source, /["']subscription-required["']\s*:\s*403/);
});

test("every Payment mutation panel presents the localized billing recovery state", async () => {
  const sources = await Promise.all(mutationPanels.map((path) => readFile(path, "utf8")));
  for (const source of sources) {
    assert.match(source, /subscription-required/);
    assert.match(source, /subscriptionRequired/);
    assert.match(source, /PaymentMutationStatus|href="\/dashboard\/billing"/);
  }

  const [locale, status] = await Promise.all([
    readFile(new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url), "utf8"),
    readFile(new URL(`${paymentDirectory}payment-mutation-status.tsx`, import.meta.url), "utf8"),
  ]);
  assert.match(locale, /subscriptionRequired: "An active company subscription is required for operational Contract changes\."/);
  assert.match(locale, /subscriptionRequired: "يلزم اشتراك شركة نشط لإجراء تغييرات تشغيلية على العقد\."/);
  assert.match(status, /href="\/dashboard\/billing"/);
});

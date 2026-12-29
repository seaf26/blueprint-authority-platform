import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const payments = new URL("../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/", import.meta.url);
const locale = new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url);

test("Contract payment page groups sections into To do, History, Variations and Completion tabs", async () => {
  const [page, tabs, copy] = await Promise.all([
    readFile(new URL("page.tsx", payments), "utf8"),
    readFile(new URL("payment-workspace-tabs.tsx", payments), "utf8"),
    readFile(locale, "utf8"),
  ]);

  const slot = (name, next) => page.slice(page.indexOf(`${name}={`), next ? page.indexOf(`${next}={`) : undefined);
  assert.match(slot("todo", "history"), /<ContractorIpcClaims[\s\S]*<OwnerIpcInstructionQueue[\s\S]*<ReIpcQuantityDisputes/);
  assert.match(slot("history", "variations"), /<ContractorIpcClaimHistory[\s\S]*<OwnerIpcDisputeHistory[\s\S]*<PaymentIpcStatusHistory/);
  assert.match(slot("variations", "completion"), /<VariationOrders/);
  assert.match(slot("completion"), /<CompletionDefectsHistory[\s\S]*copy\.closeoutGateTitle/);
  assert.match(page, /className="hidden only:flex" title=\{copy\.tabs\.todoEmpty\}/);

  // Panels stay mounted so drafts and leave-page guards survive switching tabs.
  assert.equal(tabs.match(/forceMount/g)?.length, 4);
  assert.match(tabs, /data-\[state=inactive\]:hidden/);
  // Notice links open the tab that holds the card before it is focused.
  assert.match(tabs, /#ipc-\(\?:claim\|owner-dispute\|payment\)-\/i\.test\(hash\)\) return "history"/);
  assert.match(tabs, /#variation-\(\?:order\|payment\)-\/i\.test\(hash\)\) return "variations"/);
  assert.match(tabs, /window\.addEventListener\("hashchange", follow\)/);
  assert.match(tabs, /<PaymentHistoryHashResolver key=\{hash\} \/>/);

  for (const label of ['todo: "To do"', 'history: "History"', 'todo: "المطلوب منك"', 'history: "السجل"']) assert.ok(copy.includes(label), label);
});

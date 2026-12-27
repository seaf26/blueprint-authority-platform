import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const paymentDirectory = "../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/";

test("Variation Order workspace has parallel English and Arabic copy for the safe proposal lifecycle", async () => {
  const source = await readFile(new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url), "utf8");
  const englishStart = source.indexOf("        variationOrders: {", source.indexOf("      payments: {"));
  const englishEnd = source.indexOf("        ownerDisputes: {", englishStart);
  const arabicPaymentStart = source.indexOf("      payments: {", source.indexOf("      payments: {") + 1);
  const arabicStart = source.indexOf("        variationOrders: {", arabicPaymentStart);
  const arabicEnd = source.indexOf("        ownerDisputes: {", arabicStart);
  assert.ok(englishStart >= 0 && englishEnd > englishStart && arabicStart > englishEnd && arabicEnd > arabicStart);
  const english = source.slice(englishStart, englishEnd);
  const arabic = source.slice(arabicStart, arabicEnd);
  for (const key of ["title", "description", "paymentGate", "proposalTitle", "workItemId", "selectWorkItem", "workItemPinned", "noWorkItems", "origin", "reason", "changedScope", "estimatedValue", "currency", "timeImpact", "evidenceIds", "scopeDecision", "valueDecision", "workStartUnverified", "deniedAction", "unsavedChanges", "leaveUnsavedConfirm", "replaceUnsavedConfirm", "discardUnsavedConfirm", "discardUnsavedTitle", "discardUnsavedAction", "keepEditing"]) {
    assert.match(english, new RegExp(`\\b${key}:`));
    assert.match(arabic, new RegExp(`\\b${key}:`));
  }
  assert.match(english, /variations can't be claimed for payment/);
  assert.match(arabic, /لا يمكن المطالبة بأوامر التغيير في التطبيق/);
});

test("variation BFF routes require trusted same-origin CSRF and strict command fields", async () => {
  const createRoute = await readFile(new URL("../src/app/api/contracts/[contractId]/variation-orders/route.ts", import.meta.url), "utf8");
  const decisionRoute = await readFile(new URL("../src/app/api/contracts/[contractId]/variation-orders/[variationOrderId]/commands/[action]/route.ts", import.meta.url), "utf8");
  for (const source of [createRoute, decisionRoute]) {
    assert.match(source, /requestHasTrustedOrigin\(request\)/);
    assert.match(source, /requestHasValidCsrf\(request\)/);
    assert.match(source, /Cache-Control.*private, no-store/);
  }
  assert.match(createRoute, /commandType !== "payments\.variation-order\.raise"/);
  assert.match(decisionRoute, /target\.recordId === variationOrderId/);
  assert.match(decisionRoute, /decisionRole|action === "re-scope"/);
});

test("Contract Payments screen renders version history and keeps the IPC eligibility gate visible", async () => {
  const [page, panel, data, navigationGuard] = await Promise.all([
    readFile(new URL(`${paymentDirectory}page.tsx`, import.meta.url), "utf8"),
    readFile(new URL(`${paymentDirectory}variation-orders.tsx`, import.meta.url), "utf8"),
    readFile(new URL("../src/server/auth/dashboard-data.mjs", import.meta.url), "utf8"),
    readFile(new URL("../src/lib/hooks/use-unsaved-dashboard-navigation.ts", import.meta.url), "utf8"),
  ]);
  assert.match(page, /<VariationOrders\s+contractId=\{contractId\}/);
  assert.match(page, /<VariationWork [^>]*view="todo"/);
  assert.match(page, /<VariationWork [^>]*view="all"/);
  assert.match(page, /variationOrderHistory\(handle, contractId\)/);
  assert.match(panel, /lang=\{locale\}/);
  assert.match(panel, /<Card lang=\{locale\} dir=\{locale === "ar" \? "rtl" : "ltr"\}>/);
  assert.match(panel, /approvalsRecorded/);
  assert.match(panel, /unavailable-work-start-source-not-configured/);
  assert.match(panel, /retry\?\.key === retryKey/);
  assert.match(panel, /item\.contractBusinessVersion === contractBusinessVersion/);
  assert.match(panel, /copy\.priorContractVersion/);
  assert.match(panel, /dirtyForms/);
  assert.match(panel, /useUnsavedDashboardNavigation\(copy\.leaveUnsavedConfirm\)/);
  assert.match(navigationGuard, /window\.history\.go\(currentIndex - destinationIndex\)/);
  assert.match(navigationGuard, /window\.history\.replaceState\(protectedState, "", protectedUrl\)/);
  assert.match(navigationGuard, /clearAllDrafts\(\)/);
  assert.match(panel, /copy\.discardUnsavedConfirm/);
  assert.match(panel, /<AlertDialog open=\{discardIntent !== null\}/);
  assert.match(panel, /AlertDialogContent lang=\{locale\} dir=\{locale === "ar" \? "rtl" : "ltr"\}/);
  assert.match(panel, /function requestRevision\(/);
  assert.match(panel, /function confirmDiscard\(/);
  assert.doesNotMatch(panel, /window\.confirm\(/);
  assert.match(panel, /clearDirty\(dirtyKey\)/);
  assert.match(panel, /<bdi dir="ltr">/);
  assert.match(data, /data\.paymentEligibility !== "unavailable-work-start-source-not-configured"/);
  assert.match(data, /!Array\.isArray\(data\.workItems\)/);
  assert.match(data, /workItems\.push\(\{ id: workItem\.id, itemCode: workItem\.itemCode, description: workItem\.description \}\)/);
  assert.match(panel, /history\.workItems\.map\(\(workItem\) => <option/);
  assert.match(panel, /disabled=\{working \|\| editing !== null \|\| history\.workItems\.length === 0\}/);
  assert.match(panel, /copy\.workItemPinned/);
  assert.match(panel, /history\.workItems\.length === 0/);
  assert.match(data, /version\.state !== expectedState/);
  assert.match(data, /data\.outcome === "historical-result" \? "replayed" : "committed"/);
  assert.doesNotMatch(panel, /approvedValue|includeVariationValueInIpc|calculateVariationAmount/i);
});

test("variation claim routes take only the known steps and a whole number of basis points", async () => {
  const api = "../src/app/api/contracts/[contractId]/payment-variation-claims/";
  const [claim, step] = await Promise.all([
    readFile(new URL(`${api}route.ts`, import.meta.url), "utf8"),
    readFile(new URL(`${api}[claimId]/[step]/route.ts`, import.meta.url), "utf8"),
  ]);
  for (const source of [claim, step]) {
    assert.match(source, /sessionCommand\(/);
    assert.match(source, /Number\.isInteger\(value\)/);
  }
  assert.match(step, /\["check", "certify", "send-back"\]\.includes\(step\)/);
});

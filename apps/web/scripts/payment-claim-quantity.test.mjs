import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { isQuantityWithinAvailable } from "../src/lib/payments/quantity-decimal.mjs";

const form = new URL(
  "../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/contractor-ipc-claims.tsx",
  import.meta.url,
);

test("claim quantity comparison preserves decimal precision for available quantity", () => {
  assert.equal(isQuantityWithinAvailable("8.5", "8.500000000"), true);
  assert.equal(isQuantityWithinAvailable("8.500000001", "8.5"), false);
  assert.equal(isQuantityWithinAvailable("9", "10"), true);
  assert.equal(isQuantityWithinAvailable("10.0001", "10"), false);
});

test("claim quantity comparison rejects malformed quantities", () => {
  assert.equal(isQuantityWithinAvailable("1e3", "1000"), false);
  assert.equal(isQuantityWithinAvailable("1.0000000000", "2"), false);
  assert.equal(isQuantityWithinAvailable("1", "not-a-quantity"), false);
});

test("Contractor claim form checks each entered quantity against the current remaining quantity before submission", async () => {
  const source = await readFile(form, "utf8");

  assert.match(source, /isQuantityWithinAvailable\(claimedQuantity, item\.remainingClaimableQuantity\)/);
  assert.match(source, /if \(exceedsAvailable\) \{[\s\S]*?setMessage\(copy\.exceeds\);[\s\S]*?return;/);
  assert.match(source, /exceedsAvailable \? \([\s\S]*?role="alert"[\s\S]*?copy\.exceeds/);
});

test("Grade B claim options link to their exact Site inspection for follow-up without changing claim quantity", async () => {
  const [source, locale] = await Promise.all([
    readFile(form, "utf8"),
    readFile(new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url), "utf8"),
  ]);

  const cardContent = source.match(/<CardContent className="space-y-3">([\s\S]*?)<\/CardContent>/)?.[1];
  assert.ok(cardContent, "claim option keeps its condition and quantity controls in the card content");

  const gradeBConditionCard = cardContent.match(
    /\{item\.conditions\.map\(\(condition\) => \(\s*(<div key=\{`\$\{id\}-\$\{condition\.description\}`} className="rounded-md border p-3 text-sm">[\s\S]*?<\/div>)\s*\)\)\}/,
  )?.[1];
  assert.ok(gradeBConditionCard, "Grade B conditions render in their own condition card");
  assert.match(gradeBConditionCard, /<p>\{copy\.gradeBCondition\}:/);
  assert.match(
    gradeBConditionCard,
    /<Link\s+className="mt-2 inline-block text-primary underline underline-offset-4"\s+href=\{`\/dashboard\/site\/inspections\/\$\{encodeURIComponent\(item\.inspectionRef\.recordId\)\}\?contractId=\$\{encodeURIComponent\(contractId\)\}&projectId=\$\{encodeURIComponent\(projectId\)\}`}\s*>\s*\{copy\.siteFollowUp\}\s*<\/Link>/,
  );

  assert.match(
    cardContent,
    /<div className="max-w-xs space-y-2">\s*<Label htmlFor=\{`claim-\$\{id\}`}\>[\s\S]*?\{copy\.claimQuantity\}[\s\S]*?<\/Label>\s*<Input\s+id=\{`claim-\$\{id\}`}[\s\S]*?value=\{quantities\[id\] \?\? ""\}/,
    "the claim quantity input remains available alongside the Grade B follow-up card",
  );
  assert.match(locale, /siteFollowUp: "View Site follow-up"/);
  assert.match(locale, /siteFollowUp: "عرض متابعة الموقع"/);
});

test("Contractor quantity drafts persist, restore, discard with history, and require a saved version before submission", async () => {
  const [source, locale, discardRoute] = await Promise.all([
    readFile(form, "utf8"),
    readFile(new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/app/api/contracts/[contractId]/payment-ipc-claim-drafts/[workItemId]/discard/route.ts", import.meta.url), "utf8"),
  ]);

  assert.match(source, /\/payment-ipc-claim-drafts\/\$\{encodeURIComponent\(selectedWorkItemRef\)\}\/discard`/);
  assert.match(discardRoute, /requestHasTrustedOrigin\(request\) \|\| !requestHasValidCsrf\(request\)/);
  assert.match(discardRoute, /discardPaymentIpcClaimDraft\(handle, \{ contractId, workItemId, commandId, expectedVersion/);
  assert.match(source, /const hasDraft = Object\.values\(quantities\)\.some/);
  assert.match(source, /AlertDialogTitle>\{copy\.discardDraftTitle\}/);
  assert.match(source, /useUnsavedDashboardNavigation\(copy\.leaveUnsavedConfirm\)/);
  assert.match(source, /markDirty\(`contractor-ipc:\$\{selectedWorkItemRef\}`\)/);
  assert.match(source, /clearDirty\(`contractor-ipc:\$\{selectedWorkItemRef\}`\)/);
  assert.match(source, /\{hasUnsavedChanges \? <Alert role="status">/);
  assert.match(source, /payment-ipc-claim-drafts/);
  assert.match(source, /draftBusinessVersion/);
  assert.match(source, /draftMatchesCurrent()/);
  assert.match(source, /setSavedDrafts/);
  assert.match(source, /setDirtyWorkItems/);
  assert.match(source, /for \(const line of lines\) delete next\[line\.acceptedQuantityId\]/);
  assert.match(locale, /draftOnServer: "Draft is saved on this Contract/);
  assert.match(locale, /draftOnServer: "المسودة محفوظة لهذا العقد/);
  assert.match(locale, /draftSaveRequired:/);
  assert.match(locale, /unsavedDraftChanges: "You have unsaved claim quantities/);
  assert.match(locale, /unsavedDraftChanges: "لديك كميات مطالبة غير محفوظة/);
});

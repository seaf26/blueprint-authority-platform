import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("Contract Site SLA settings protect edits and clear only after a confirmed save", () => {
  const form = read("../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/site-inspection-sla/site-inspection-sla-form.tsx");
  const locale = read("../src/lib/i18n/dashboard-locale.ts");

  assert.match(form, /useUnsavedDashboardNavigation\(copy\.leaveUnsavedConfirm\)/);
  assert.match(form, /markDirty\("site-inspection-sla"\)/);
  assert.match(form, /clearDirty\("site-inspection-sla"\)/);
  assert.match(form, /role="status">\{copy\.unsavedStatus\}/);
  assert.match(form, /commandId\.current = ""/);
  assert.match(locale, /Leave this page and discard the unsaved inspection response-time settings\?/);
  assert.match(locale, /هل تريد مغادرة الصفحة وإهمال إعداد أوقات الاستجابة للمعاينات غير المحفوظ؟/);

  const success = form.indexOf('body?.status !== "configured"');
  const clear = form.indexOf('clearDirty("site-inspection-sla")');
  assert.ok(success >= 0 && clear > success);
  assert.match(form, /disabled=\{pending\}/);
});

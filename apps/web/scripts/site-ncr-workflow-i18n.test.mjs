import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const workflow = new URL("../src/app/(main)/dashboard/site/site-ncr-workflow.tsx", import.meta.url);
const dashboardLocale = new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url);

test("Site NCR workflow uses localized form, history, response, and decision copy in both dashboard locales", async () => {
  const [source, locale] = await Promise.all([readFile(workflow, "utf8"), readFile(dashboardLocale, "utf8")]);

  assert.match(source, /const copy = dashboardMessages\[locale\]\.siteNcrWorkflow/);
  assert.match(source, /useUnsavedDashboardNavigation\(copy\.leaveUnsavedConfirm\)/);
  assert.match(source, /onChange=\{\(\) => navigation\.markDirty\("site-ncr-raise"\)\}/);
  assert.match(source, /site-ncr-\$\{ncr\.ref\.recordId\}-response/);
  assert.match(source, /site-ncr-\$\{ncr\.ref\.recordId\}-review/);
  assert.match(source, /site-ncr-\$\{ncr\.ref\.recordId\}-deadline/);
  assert.match(source, /navigation\.clearDirty\("site-ncr-raise"\)/);
  assert.match(source, /navigation\.clearDirty\(`site-ncr-\$\{ncr\.ref\.recordId\}-response`\)/);
  assert.match(source, /navigation\.clearDirty\(`site-ncr-\$\{ncr\.ref\.recordId\}-review`\)/);
  assert.match(source, /navigation\.clearDirty\(`site-ncr-\$\{ncr\.ref\.recordId\}-deadline`\)/);
  assert.match(source, /disabled=\{busy\}/);
  assert.match(source, /navigation\.hasUnsavedChanges \? <p role="status"/);
  assert.match(source, /lang=\{locale\}/);
  assert.match(source, /dir=\{locale === "ar" \? "rtl" : "ltr"\}/);
  assert.match(source, /copy\.raise\.title/);
  assert.match(source, /copy\.response\.title/);
  assert.match(source, /copy\.review\.title/);
  assert.match(source, /copy\.messages\.raiseSucceeded/);
  assert.match(source, /copy\.history\.empty/);
  assert.match(source, /const \[nextCursor, setNextCursor\] = useState<string \| null>\(null\)/);
  assert.match(source, /new URLSearchParams\(\{ cursor: nextCursor \}\)/);
  assert.match(source, /seenCursors\.current\.has\(body\.nextCursor\)/);
  assert.match(source, /existing\.add\(item\.ref\.recordId\)/);
  assert.match(source, /setItems\(\(current\) =>/);
  assert.match(source, /copy\.history\.loadMore/);
  assert.match(source, /copy\.history\.loadingMore/);
  assert.match(source, /copy\.history\.loadMoreFailed/);
  assert.match(source, /state === "hidden" \? copy\.hidden/);
  assert.match(source, /if \(state !== "ready"\) \{[\s\S]*?const status = state === "loading" \? copy\.loading : state === "hidden" \? copy\.hidden : copy\.unavailable/);
  assert.match(source, /<p dir="auto">\{item\.description\}<\/p>/);
  assert.match(source, /<bdi dir="auto">\{item\.correctiveAction \?\? copy\.history\.noCorrectiveAction\}<\/bdi>/);
  assert.match(source, /formatProjectDateTime\(item\.issuedAt, locale, timeZone\)/);
  assert.match(source, /new Intl\.NumberFormat\(locale === "ar" \? "ar-EG" : "en-GB"\)\.format\(index \+ 1\)/);

  assert.match(locale, /siteNcrWorkflow:\s*\{/);
  assert.match(locale, /title: "Non-conformance reports"/);
  assert.match(locale, /title: "تقارير عدم المطابقة"/);
  assert.match(locale, /unsavedChanges: "You have unsaved NCR details or evidence\./);
  assert.match(locale, /unsavedChanges: "لديك تفاصيل أو أدلة لحالة عدم مطابقة لم تُحفظ\./);
  assert.match(locale, /leaveUnsavedConfirm: "Leave this page and discard the unsaved NCR work\?"/);
  assert.match(locale, /leaveUnsavedConfirm: "هل تريد مغادرة الصفحة والتخلص من العمل غير المحفوظ لحالة عدم المطابقة؟"/);
  assert.match(locale, /hidden: "NCR actions are unavailable for this account or Contract\."/);
  assert.match(locale, /hidden: "إجراءات عدم المطابقة غير متاحة لهذا الحساب أو العقد\."/);
  assert.match(locale, /loadMore: "Load more NCRs"/);
  assert.match(locale, /loadMore: "تحميل المزيد من حالات عدم المطابقة"/);
  assert.match(
    locale,
    /raiseSucceeded: "NCR issued and saved\. It is now visible to authorised Contract participants\."/,
  );
  assert.match(
    locale,
    /raiseSucceeded: "تم إصدار حالة عدم المطابقة وحفظها\. وهي الآن ظاهرة للمشاركين المخوّلين في العقد\."/,
  );
});

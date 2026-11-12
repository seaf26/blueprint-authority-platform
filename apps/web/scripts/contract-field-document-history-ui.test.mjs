import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const pageFile = new URL(
  "../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/handover/page.tsx",
  import.meta.url,
);
const localeFile = new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url);

test("Contract handover keeps historical field references distinct from field-ready drawing actions", async () => {
  const [page, locale] = await Promise.all([readFile(pageFile, "utf8"), readFile(localeFile, "utf8")]);
  const start = page.indexOf("<Card>\n        <CardHeader>\n          <CardTitle>{copy.fieldHistoryTitle}");
  const end = page.indexOf("</Card>", start);
  const historyPanel = start >= 0 && end >= start ? page.slice(start, end) : "";

  assert.match(page, /contractFieldDocumentHistory\(handle, contractId\)/);
  assert.match(page, /fieldDocumentHistory\.status === "unauthenticated"/);
  assert.match(historyPanel, /fieldDocumentHistory\.documents\.map/);
  assert.match(historyPanel, /document\.discipline/);
  assert.match(historyPanel, /fieldHistoryShopRevision/);
  assert.match(historyPanel, /fieldHistoryDesignRevision/);
  assert.match(historyPanel, /fieldHistoryReasons\[document\.reason\]/);
  assert.match(historyPanel, /fieldHistoryNotForSiteUse/);
  assert.match(historyPanel, /<details className="text-muted-foreground mt-3 text-xs">/);
  assert.match(historyPanel, /document\.shopDrawingId/);
  assert.match(historyPanel, /document\.designRevisionId/);
  assert.match(historyPanel, /document\.fileVersionId/);
  assert.doesNotMatch(historyPanel, /<SiteEvidencePreview/);
  assert.doesNotMatch(historyPanel, /href=/);

  for (const value of [
    'fieldHistoryTitle: "Historical drawings — not for site use"',
    'fieldHistoryDescription: "These records are not current field instructions and must not be used to perform work."',
    'fieldHistoryTitle: "رسومات سابقة — غير صالحة للاستخدام بالموقع"',
    'fieldHistoryDescription: "هذه السجلات ليست تعليمات تنفيذ حالية، ويجب عدم استخدامها لتنفيذ الأعمال."',
    "fieldHistoryNotForSiteUse:",
    "fieldHistoryTechnicalReferences:",
    "fieldHistoryReasons:",
  ]) {
    assert.match(locale, new RegExp(value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  }
});

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const page = new URL("../src/app/(main)/dashboard/site/inspections/[inspectionId]/page.tsx", import.meta.url);
const locale = new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url);

test("Site inspection detail localizes shell copy and fallback states for both dashboard locales", async () => {
  const [pageSource, localeSource] = await Promise.all([readFile(page, "utf8"), readFile(locale, "utf8")]);

  for (const key of [
    "invalidScopeTitle",
    "invalidScopeDetail",
    "accessDeniedTitle",
    "accessDeniedDetail",
    "unavailableTitle",
    "unavailableDetail",
    "backToQueue",
    "summaryTitle",
    "drawing",
    "linkedRfiAnswer",
    "inspectionEvidence",
    "noEvidenceAttached",
    "decision",
    "acceptedGrade",
    "openContractorCondition",
    "contractorResponseAwaitingReview",
    "contractorResponseEvidence",
    "consultantInstruction",
    "ncr",
    "followUp",
  ]) {
    assert.match(pageSource, new RegExp(`copy\\.${key}`));
    assert.match(localeSource, new RegExp(`${key}: "[^"]+"`));
  }

  assert.match(pageSource, /<Status[\s\S]*?locale=\{locale\}/);
  assert.match(pageSource, /function Status[\s\S]*?dir=\{locale === "ar" \? "rtl" : "ltr"\}[\s\S]*?lang=\{locale\}/);
  assert.match(localeSource, /invalidScopeTitle: "Inspection unavailable"/);
  assert.match(localeSource, /invalidScopeTitle: "الفحص غير متاح"/);
  assert.match(localeSource, /backToQueue: "Back to Site queue"/);
  assert.match(localeSource, /backToQueue: "العودة إلى قائمة الموقع"/);
  assert.match(pageSource, /\{copy\.ncr\}: \{gradeDNcr\.reason\}/);
  assert.match(pageSource, /\{copy\.followUp\}: \{correctionFollowUp\.state\}/);
  assert.match(localeSource, /ncr: "NCR"/);
  assert.match(localeSource, /ncr: "حالة عدم المطابقة"/);
  assert.match(localeSource, /followUp: "Correction follow-up"/);
  assert.match(localeSource, /followUp: "فحص المتابعة التصحيحية"/);
});

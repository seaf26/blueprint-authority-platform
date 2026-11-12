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
    "ncr",
    "followUp",
  ]) {
    assert.match(pageSource, new RegExp(`copy\\.${key}`));
    assert.match(localeSource, new RegExp(`${key}: "[^"]+"`));
  }
  assert.match(pageSource, /copy\.gradeDNcrReview\.furtherInstructions/);
  assert.match(localeSource, /furtherInstructions: "Further instructions"/);
  assert.match(localeSource, /furtherInstructions: "تعليمات إضافية"/);

  assert.match(pageSource, /<Status[\s\S]*?locale=\{locale\}/);
  assert.match(pageSource, /function Status[\s\S]*?dir=\{locale === "ar" \? "rtl" : "ltr"\}[\s\S]*?lang=\{locale\}/);
  assert.match(localeSource, /invalidScopeTitle: "Inspection unavailable"/);
  assert.match(localeSource, /invalidScopeTitle: "الفحص غير متاح"/);
  assert.match(localeSource, /backToQueue: "Back to Site queue"/);
  assert.match(localeSource, /backToQueue: "العودة إلى قائمة الموقع"/);
  assert.match(pageSource, /\{copy\.ncr\}: <bdi dir="auto">\{gradeDNcr\.reason\}<\/bdi>/);
  assert.match(pageSource, /\{copy\.followUp\}: <bdi dir="auto">\{localizedInspectionState\(correctionFollowUp\.state, locale\)\}<\/bdi>/);
  assert.match(pageSource, /\{copy\.condition\}: <bdi dir="auto">\{entry\.gradeABOutcome\.conditionDescription\}<\/bdi>/);
  assert.match(localeSource, /condition: "Contractor condition"/);
  assert.match(localeSource, /condition: "ملاحظة على المقاول"/);
  assert.match(pageSource, /entry\.gradeCDecision\.evidenceFileVersionIds\.map\(\(fileVersionId, index\) => \([\s\S]*?<SiteEvidencePreview/);
  assert.match(pageSource, /entry\.gradeDDecision\.evidenceFileVersionIds\.map\(\(fileVersionId, index\) => \([\s\S]*?<SiteEvidencePreview/);
  assert.match(pageSource, /item\.evidenceRefs\.map\(\(ref, index\) => \([\s\S]*?<SiteEvidencePreview/);
  assert.match(pageSource, /site-inspections\/\$\{encodeURIComponent\(context\.ref\.recordId\)\}\/evidence\/\$\{encodeURIComponent\(ref\.fileVersionId\)\}/);
  assert.match(pageSource, /site-inspections\/\$\{encodeURIComponent\(entry\.ref\.recordId\)\}\/evidence/);
  assert.match(pageSource, /<bdi dir="auto">\{item\.activity\}<\/bdi>/);
  assert.match(pageSource, /localizedDiscipline\(item\.discipline, locale\)/);
  assert.match(pageSource, /localizedDiscipline\(context\.discipline, locale\)/);
  assert.match(pageSource, /permittedProjectDetails\(handle, projectId\)/);
  assert.match(pageSource, /projectResult\.project\.settings\.timezone/);
  assert.match(pageSource, /function formatDateTime\(value: string, locale: DashboardLocale, timeZone: string\)/);
  assert.match(pageSource, /formatDateTime\(item\.recordedAt, locale, timeZone\)/);
  assert.match(pageSource, /new Intl\.NumberFormat\(locale === "ar" \? "ar-EG" : "en-GB"\)\.format\(index \+ 1\)/);
  assert.match(pageSource, /<bdi dir="auto">\{item\.decision\.reason\}<\/bdi>/);
  assert.match(pageSource, /<bdi dir="auto">\{item\.gradeOutcome\.conditionDescription\}<\/bdi>/);
  assert.match(pageSource, /<bdi dir="auto">\{entry\.gradeDDecision\.reason\}<\/bdi>/);
  assert.match(pageSource, /<bdi dir="auto">\{item\.reason\}<\/bdi>/);
  assert.match(localeSource, /ncr: "NCR"/);
  assert.match(localeSource, /ncr: "حالة عدم المطابقة"/);
  assert.match(localeSource, /followUp: "Correction follow-up"/);
  assert.match(localeSource, /followUp: "فحص المتابعة التصحيحية"/);
});

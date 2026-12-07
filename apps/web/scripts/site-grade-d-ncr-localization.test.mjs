import React from "react";

import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const localePath = new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url);
const responsePath = new URL(
  "../src/app/(main)/dashboard/site/inspections/[inspectionId]/site-grade-d-ncr-response-form.tsx",
  import.meta.url,
);
const reviewPath = new URL(
  "../src/app/(main)/dashboard/site/inspections/[inspectionId]/site-grade-d-ncr-review-form.tsx",
  import.meta.url,
);

function loadTypescript(path, mocks = {}) {
  const source = readFileSync(path, "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      jsx: ts.JsxEmit.ReactJSX,
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  });
  const loaded = { exports: {} };
  const localRequire = (name) => mocks[name] ?? require(name);
  new Function("require", "module", "exports", outputText)(localRequire, loaded, loaded.exports);
  return loaded.exports;
}

function nativeElement(name) {
  return ({ children, ...props }) => React.createElement(name, props, children);
}

const sharedMocks = {
  "next/navigation": { useRouter: () => ({ refresh: () => undefined }) },
  "@/components/ui/button": { Button: nativeElement("button") },
  "@/components/ui/input": { Input: nativeElement("input") },
  "@/components/ui/label": { Label: nativeElement("label") },
  "@/components/ui/textarea": { Textarea: nativeElement("textarea") },
  "@/lib/i18n/project-date-time.mjs": {
    projectDateTimeInputToIso: () => null,
    projectDateTimeIsoToInput: (value) => value.slice(0, 16),
  },
  "@/lib/i18n/project-time-zone-note": { ProjectTimeZoneNote: () => null },
  "../../api-date-time.mjs": { apiDateTime: (value) => value ?? null },
  "@/lib/hooks/use-unsaved-dashboard-navigation": {
    useUnsavedDashboardNavigation: () => ({ hasUnsavedChanges: false, markDirty: () => undefined, clearDirty: () => undefined }),
  },
};

const messages = loadTypescript(localePath).dashboardMessages;
sharedMocks["@/lib/i18n/dashboard-locale"] = { dashboardMessages: messages };

test("Grade D Contractor response form renders Arabic copy and RTL labels", () => {
  const response = loadTypescript(responsePath, sharedMocks).SiteGradeDNcrResponseForm;
  const copy = messages.ar.siteInspection.gradeDNcrResponse;
  assert.ok(copy, "Grade D response messages exist in the Arabic dashboard dictionary");

  const html = renderToStaticMarkup(
    React.createElement(response, {
      businessVersion: 1,
      contractId: "contract-id",
      copy,
      locale: "ar",
      ncrId: "ncr-id",
      responseBusinessVersion: 1,
    }),
  );

  assert.match(html, /lang="ar"/);
  assert.match(html, /dir="rtl"/);
  assert.match(html, /رد المقاول/);
  assert.match(html, /الإجراء المتخذ/);
  assert.match(html, /دليل التصحيح/);
  assert.match(html, /إرسال الرد/);
  assert.doesNotMatch(html, /لم يتم إرسال رد التصحيح/);
  assert.doesNotMatch(html, /Contractor response|Action taken|Correction photo|Submit response/);
});

test("Grade D Contractor response draft stays protected until the response is confirmed", () => {
  const source = readFileSync(responsePath, "utf8");
  const locale = readFileSync(localePath, "utf8");
  assert.match(source, /useUnsavedDashboardNavigation\(copy\.leaveUnsavedConfirm\)/);
  assert.match(source, /onChange=\{\(\) => markDirty\(draftKey\)\}/);
  assert.match(source, /clearDirty\(draftKey\)/);
  assert.match(source, /setMessage\(copy\.messages\.saved\);\s*clearDirty\(draftKey\);/);
  assert.match(source, /hasUnsavedChanges \? <p className="text-muted-foreground text-sm" role="status">\{copy\.unsavedStatus\}/);
  assert.match(locale, /unsavedStatus: "لم يتم إرسال رد التصحيح أو دليله على حالة عدم المطابقة بدرجة د\."/);
  assert.match(source, /onChange=\{\(event\) => setFile\(event\.target\.files\?\.\[0\] \?\? null\)\}/);
});

test("Grade D completion-time validation uses the API clock when available", () => {
  const source = readFileSync(responsePath, "utf8");
  assert.match(source, /projectDateTimeIsoToInput\(serverTime \?\? new Date\(\)\.toISOString\(\), timeZone\)/);
  assert.match(source, /epochMilliseconds: epochMilliseconds \+ performance\.now\(\) - startedAt/);
  assert.match(source, /Date\.parse\(completedAtIso\) > serverNow/);
  assert.doesNotMatch(source, /Date\.now\(\)/);
});

test("Grade D Consultant review form renders Arabic copy and RTL labels", () => {
  const review = loadTypescript(reviewPath, sharedMocks).SiteGradeDNcrReviewForm;
  const copy = messages.ar.siteInspection.gradeDNcrReview;
  assert.ok(copy, "Grade D review messages exist in the Arabic dashboard dictionary");

  const html = renderToStaticMarkup(
    React.createElement(review, {
      acceptedQuantityRef: null,
      businessVersion: 1,
      canClose: false,
      canReview: true,
      contractId: "contract-id",
      copy,
      decisionBusinessVersion: 1,
      locale: "ar",
      ncrId: "ncr-id",
      redoInspectionRef: null,
      responseBusinessVersion: 1,
      responseId: "response-id",
    }),
  );

  assert.match(html, /lang="ar"/);
  assert.match(html, /dir="rtl"/);
  assert.match(html, /مراجعة الاستشاري/);
  assert.match(html, /سبب المراجعة/);
  assert.match(html, /تعليمات إضافية/);
  assert.match(html, /إرسال التعليمات/);
  assert.doesNotMatch(html, /Consultant review|Review reason|Further instructions|Send instructions/);
});

test("Grade D Consultant decision draft stays protected until a decision is confirmed", () => {
  const source = readFileSync(reviewPath, "utf8");
  assert.match(source, /useUnsavedDashboardNavigation\(copy\.leaveUnsavedConfirm\)/);
  assert.match(source, /onChange=\{\(\) => markDirty\(draftKey\)\}/);
  assert.match(source, /clearDirty\(draftKey\)/);
  assert.match(source, /setMessage\(closeMode \? copy\.messages\.closed : copy\.messages\.instructionsSaved\);\s*clearDirty\(draftKey\);/);
  assert.match(source, /markDirty\(draftKey\);\s*setCloseMode/);
  assert.match(source, /role="status">\{copy\.unsavedStatus\}/);
});

import React from "react";

import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const localePath = new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url);
const formPath = new URL(
  "../src/app/(main)/dashboard/projects/[projectId]/tenders/new/tender-publication-form.tsx",
  import.meta.url,
);

function loadTypescript(path, mocks = {}) {
  const source = readFileSync(path, "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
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
  "next/navigation": { useRouter: () => ({ push: () => undefined, refresh: () => undefined }) },
  "@/components/ui/button": { Button: nativeElement("button") },
  "@/components/ui/card": {
    Card: nativeElement("section"),
    CardContent: nativeElement("div"),
    CardDescription: nativeElement("p"),
    CardHeader: nativeElement("header"),
    CardTitle: nativeElement("h2"),
  },
  "@/components/ui/input": { Input: nativeElement("input") },
  "@/components/ui/textarea": { Textarea: nativeElement("textarea") },
  "@/lib/hooks/use-unsaved-dashboard-navigation": {
    useUnsavedDashboardNavigation: () => ({ hasUnsavedChanges: false, markDirty: () => undefined, clearDirty: () => undefined }),
  },
};

const messages = loadTypescript(localePath).dashboardMessages;
const tenderBlockerCopyModule = loadTypescript(new URL("../src/lib/i18n/tender-blocker-copy.ts", import.meta.url));
function MockProjectTimeZoneNote() {
  return null;
}
function MockBlockerHelp() {
  return null;
}

test("Tender publication form renders Arabic labels, blockers, and both resubmission choices", () => {
  const form = loadTypescript(formPath, {
    ...sharedMocks,
    "@/lib/i18n/dashboard-locale": { dashboardMessages: messages },
    "@/lib/i18n/project-date-time.mjs": { projectDateTimeInputToIso: () => null },
    "@/lib/i18n/project-time-zone-note": { ProjectTimeZoneNote: MockProjectTimeZoneNote },
    "@/components/blocker-help": { BlockerHelp: MockBlockerHelp },
    "@/lib/i18n/tender-blocker-copy": tenderBlockerCopyModule,
  }).TenderPublicationForm;
  const html = renderToStaticMarkup(
    React.createElement(form, {
      projectId: "00000000-0000-0000-0000-000000000001",
      workFields: [{ id: "00000000-0000-0000-0000-000000000002", code: "civil", label: "Civil" }],
      documents: [
        {
          id: "00000000-0000-4000-8000-000000000003",
          kind: "penaltyRules",
          title: "Synthetic penalty terms",
          version: 2,
          isCurrent: true,
          fileVersionId: "00000000-0000-4000-8000-000000000004",
          filename: "penalty-rules-v2.pdf",
          mediaType: "application/pdf",
        },
      ],
      locale: "ar",
      copy: messages.ar.tenderPublication,
    }),
  );

  assert.match(html, /lang="ar"/);
  assert.match(html, /dir="rtl"/);
  assert.match(html, /نطاق الحزمة/);
  assert.match(html, /مستند شروط الجزاءات الصادر/);
  assert.match(html, /penalty-rules-v2\.pdf/);
  assert.match(html, /لا تفسر المنصة الشروط أو تفعّلها/);
  assert.match(html, /لا يسمح بإعادة التقديم/);
  assert.match(html, /بعد الرسوب حتى الموعد المحدد/);
  assert.match(html, /نشر حزمة المناقصة/);
  assert.equal(messages.ar.tenderPublication.unsavedStatus, "لم يتم نشر إعدادات حزمة المناقصة بعد.");
  const source = readFileSync(formPath, "utf8");
  // Owner decision 17 Dec 2026: blockers show through the shared BlockerHelp list, and the fixers are told.
  assert.match(source, /<BlockerHelp\s+projectId=\{projectId\}[\s\S]*?notify/);
  assert.doesNotMatch(source, /list-disc[^\"]*pl-5/);
  assert.match(html, /companyRegistration: type\/subtype/);
  assert.match(html, /financialStatements: type\/subtype/);
  assert.doesNotMatch(html, /Package scope|Publish Tender package|After Fail until the configured deadline/);
});

test("Tender publication drafts stay protected until the exact package receipt is confirmed", () => {
  const source = readFileSync(formPath, "utf8");
  assert.match(source, /useUnsavedDashboardNavigation\(copy\.leaveUnsavedConfirm\)/);
  assert.match(source, /onChange=\{\(\) => markDirty\(draftKey\)\}/);
  assert.match(source, /clearDirty\(draftKey\);\s*setStatus\(\{ kind: "published"/);
  assert.match(source, /<fieldset disabled=\{pending\} className="contents">/);
  assert.match(source, /role="status">\{copy\.unsavedStatus\}/);
});

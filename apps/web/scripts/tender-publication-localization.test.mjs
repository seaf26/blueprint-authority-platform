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

const tenderFormCopyModule = loadTypescript(new URL("../src/lib/i18n/tender-form-copy.ts", import.meta.url));
const tenderAccessCopyModule = loadTypescript(new URL("../src/lib/i18n/tender-access-copy.ts", import.meta.url));

function renderForm(locale) {
  const form = loadTypescript(formPath, {
    ...sharedMocks,
    "@/lib/i18n/dashboard-locale": { dashboardMessages: messages, interpolate: (text, values) => text.replace(/\{(\w+)\}/g, (_, key) => String(values[key] ?? "")) },
    "@/lib/i18n/project-date-time.mjs": { projectDateTimeInputToIso: () => null },
    "@/lib/i18n/project-time-zone-note": { ProjectTimeZoneNote: MockProjectTimeZoneNote },
    "@/components/blocker-help": { BlockerHelp: MockBlockerHelp },
    "@/components/file-drop-input": { FileDropInput: nativeElement("input") },
    "@/lib/i18n/tender-blocker-copy": tenderBlockerCopyModule,
    "@/lib/i18n/tender-form-copy": tenderFormCopyModule,
    "@/lib/i18n/tender-access-copy": tenderAccessCopyModule,
    "@/components/ui/required-mark": { RequiredMark: () => null },
    "@/lib/i18n/boq-sheet-copy": loadTypescript(new URL("../src/lib/i18n/boq-sheet-copy.ts", import.meta.url)),
    "./boq-sheet-choice": { BoqSheetChoice: ({ label }) => React.createElement("section", { id: "boq-version" }, label) },
    "@/components/tender/company-picker": { CompanyPicker: () => null, loadContractorCompanies: async () => [] },
    "@/components/tender/outside-invitee-rows": { OutsideInviteeRows: () => null, readyInvitees: () => [] },
    "./boq-sheet-builder": { BoqChoice: ({ label }) => React.createElement("section", { id: "boq-version" }, label) },
  }).TenderPublicationForm;
  return renderToStaticMarkup(
    React.createElement(form, {
      projectId: "00000000-0000-0000-0000-000000000001",
      workFields: [{ id: "00000000-0000-0000-0000-000000000002", code: "civil", label: "Civil" }],
      documents: [],
      locale,
      timeZone: "Africa/Cairo",
      copy: messages[locale].tenderPublication,
    }),
  );
}

// Owner decision 17 Dec 2026: the new-tender form is a five-step form in plain words.
test("Tender publication form opens on step 1 in Arabic with the five steps and no technical MIME text", () => {
  const html = renderForm("ar");
  assert.match(html, /lang="ar"/);
  assert.match(html, /dir="rtl"/);
  assert.match(html, /نطاق الحزمة/);
  for (const step of tenderFormCopyModule.tenderFormCopy.ar.steps) assert.ok(html.includes(step), step);
  assert.match(html, /الخطوة 1 من 5/);
  assert.match(html, /من يرى هذه المناقصة؟/);
  assert.match(html, /بدعوة فقط/);
  assert.match(html, /التالي/);
  assert.doesNotMatch(html, /type\/subtype|MIME|Package scope|Publish Tender package/);
  const source = readFileSync(formPath, "utf8");
  // Blockers show through the shared BlockerHelp list, and the fixers are told.
  assert.match(source, /<BlockerHelp\s+projectId=\{projectId\}[\s\S]*?notify/);
  assert.doesNotMatch(source, /list-disc[^\"]*pl-5/);
});

test("Tender form picks a standard section, uploads documents in place and defaults evidence to PDF and photos", () => {
  const source = readFileSync(formPath, "utf8");
  assert.match(source, /const SECTION_KEYS = \[/);
  assert.match(source, /<option value="other">\{words\.sectionOther\}<\/option>/);
  assert.match(source, /const DEFAULT_TYPES: FileTypeKey\[\] = \["pdf", "photo"\]/);
  assert.match(source, /fetch\(`\/api\/projects\/\$\{encodeURIComponent\(projectId\)\}\/documents`, \{\s*method: "POST"/);
  assert.match(source, /<FileDropInput/);
  const copy = tenderFormCopyModule.tenderFormCopy;
  assert.deepEqual(Object.keys(copy.en.sections), Object.keys(copy.ar.sections));
  assert.equal(copy.en.steps.length, 5);
  assert.equal(copy.ar.steps.length, 5);
});

test("Tender publication drafts stay protected until the exact package receipt is confirmed", () => {
  const source = readFileSync(formPath, "utf8");
  assert.match(source, /useUnsavedDashboardNavigation\(copy\.leaveUnsavedConfirm\)/);
  assert.match(source, /markDirty\(draftKey\)/);
  assert.match(source, /clearDirty\(draftKey\);\s*window\.localStorage\.removeItem\(storageKey\);[\s\S]*?setStatus\(\{ kind: "published"/);
  assert.match(source, /<fieldset disabled=\{pending \|\| status\.kind === "published"\} className="contents">/);
  assert.match(source, /role="status">\{words\.draftSaved\}/);
});

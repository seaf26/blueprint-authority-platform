import React from "react";

import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const localePath = new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url);
const componentPath = new URL(
  "../src/app/(main)/dashboard/tenders/[tenderId]/documents/tender-document-actions.tsx",
  import.meta.url,
);
const ownerActionsPath = new URL(
  "../src/app/(main)/dashboard/tenders/[tenderId]/addenda/tender-addendum-actions.tsx",
  import.meta.url,
);
const ownerPagePath = new URL(
  "../src/app/(main)/dashboard/tenders/[tenderId]/addenda/page.tsx",
  import.meta.url,
);
const issuedDocumentsPagePath = new URL(
  "../src/app/(main)/dashboard/tenders/[tenderId]/documents/page.tsx",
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

function Button({ asChild, children, ...props }) {
  if (asChild && React.isValidElement(children)) return React.cloneElement(children, props);
  return React.createElement("button", { type: "button", ...props }, children);
}

const locale = loadTypescript(localePath);
const component = loadTypescript(componentPath, {
  "@/components/ui/button": { Button },
  "@/components/ui/card": {
    Card: nativeElement("section"),
    CardContent: nativeElement("div"),
    CardDescription: nativeElement("p"),
    CardHeader: nativeElement("header"),
    CardTitle: nativeElement("h2"),
  },
  "@/lib/i18n/dashboard-locale": locale,
  "@/lib/hooks/use-unsaved-dashboard-navigation": {
    useUnsavedDashboardNavigation: () => ({ hasUnsavedChanges: false, markDirty: () => undefined, clearDirty: () => undefined }),
  },
  "./private-file-preview": {
    TenderIssuedFilePreview: ({ copy, fileVersionId, tenderId, heading }) =>
      React.createElement(
        React.Fragment,
        null,
        heading ?? null,
        React.createElement(
          "a",
          { href: `/api/tenders/${encodeURIComponent(tenderId)}/documents/${encodeURIComponent(fileVersionId)}/download` },
          copy.download,
        ),
      ),
  },
});

const packageData = {
  packageBusinessVersion: 4,
  documents: [
    { kind: "boq", fileVersionId: "00000000-0000-4000-8000-000000000001" },
    {
      kind: "drawings",
      fileVersionId: "00000000-0000-4000-8000-000000000002",
      source: { revisionCode: "A-03" },
    },
  ],
  addenda: [
    {
      number: 2,
      businessVersion: 2,
      issuedAt: "2030-01-02T00:00:00Z",
      acknowledged: false,
      supersedesNumber: 1,
      changedFileVersionIds: ["00000000-0000-4000-8000-000000000101", "00000000-0000-4000-8000-000000000102"],
    },
  ],
};

test("bidder can disclose and download every exact file version issued in an addendum", () => {
  const html = renderToStaticMarkup(
    React.createElement(component.TenderDocumentActions, {
      copy: locale.dashboardMessages.en.issuedDocuments,
      locale: "en",
      packageNumber: "PKG-2026-014",
      tenderId: "tender/one",
      packageData,
    }),
  );

  assert.match(html, /href="\/api\/tenders\/tender%2Fone\/documents\/00000000-0000-4000-8000-000000000101\/download"/);
  assert.match(html, /href="\/api\/tenders\/tender%2Fone\/documents\/00000000-0000-4000-8000-000000000102\/download"/);
  assert.match(html, /Version ID: 00000000-0000-4000-8000-000000000101/);
  assert.match(html, /Version ID: 00000000-0000-4000-8000-000000000102/);
  assert.match(html, /<details class="text-muted-foreground text-xs"><summary class="w-fit cursor-pointer">File reference<\/summary>/);
  assert.doesNotMatch(html, /<details[^>]*\bopen(?:=|\s|>)/);
  assert.match(html, /Supersedes addendum <bdi dir="ltr">1<\/bdi>/);
  assert.match(html, /Package number: PKG-2026-014/);
  assert.match(html, /<option value="00000000-0000-4000-8000-000000000001">Bill of Quantities · document 1<\/option>/);
  assert.match(html, /<option value="00000000-0000-4000-8000-000000000002">Drawing · document 2<\/option>/);
  assert.doesNotMatch(html, /<option[^>]*>[^<]*00000000-0000-4000-8000-00000000000[12]/);
});

test("addendum download and acknowledgement labels use the active Arabic dictionary", () => {
  const html = renderToStaticMarkup(
    React.createElement(component.TenderDocumentActions, {
      copy: locale.dashboardMessages.ar.issuedDocuments,
      locale: "ar",
      packageNumber: "PKG-2026-014",
      tenderId: "tender-1",
      packageData,
    }),
  );

  assert.match(html, /تنزيل/);
  assert.match(html, /الملاحق الصادرة/);
  assert.match(html, /إقرار بالاطلاع/);
  assert.match(html, /يحل محل الملحق رقم <bdi dir="ltr">(?:1|١)<\/bdi>/);
  assert.match(html, /رقم الحزمة: PKG-2026-014/);
  assert.match(html, /مرجع الملف/);
  assert.match(html, /الملف البديل ١/);
  assert.match(html, /الملف البديل ٢/);
  assert.match(html, /<option value="00000000-0000-4000-8000-000000000001">جدول الكميات · المستند ١<\/option>/);
  assert.match(html, /<option value="00000000-0000-4000-8000-000000000002">الرسم · المستند ٢<\/option>/);
  assert.match(html, /lang="ar" dir="rtl"/);
  assert.doesNotMatch(html, /Download|Issued addenda|Acknowledge/);
});

test("acknowledgement errors distinguish invalid commands from unconfirmed outcomes", () => {
  for (const localeCode of ["en", "ar"]) {
    const copy = locale.dashboardMessages[localeCode].issuedDocuments;
    assert.equal(component.acknowledgementErrorForStatus(401, copy), copy.refreshSession);
    assert.equal(component.acknowledgementErrorForStatus(403, copy), copy.acknowledgementDenied);
    assert.equal(component.acknowledgementErrorForStatus(404, copy), copy.acknowledgementUnavailable);
    assert.equal(component.acknowledgementErrorForStatus(409, copy), copy.acknowledgementConflict);
    assert.equal(component.acknowledgementErrorForStatus(422, copy), copy.acknowledgementInvalid);
    assert.equal(component.acknowledgementErrorForStatus(502, copy), copy.acknowledgementUnconfirmed);
  }
});

test("Contractor clarification draft protects the exact source and stable retry until receipt", () => {
  const source = readFileSync(componentPath, "utf8");
  const english = locale.dashboardMessages.en.issuedDocuments;
  const arabic = locale.dashboardMessages.ar.issuedDocuments;
  assert.match(source, /useUnsavedDashboardNavigation\(copy\.clarificationLeaveConfirm\)/);
  assert.match(source, /onChange=\{\(\) => markDirty\(clarificationDraftKey\)\}/);
  assert.match(source, /clearDirty\(clarificationDraftKey\)/);
  assert.match(source, /command\.current\?\.fingerprint !== fingerprint/);
  assert.match(source, /"Idempotency-Key": attempt\.id/);
  assert.match(source, /<fieldset\s+disabled=\{pending \|\| uncertainClarification\}/);
  assert.match(source, /uncertainClarification \?\s*\(?\s*<p role="alert"/);
  assert.equal(english.clarificationUnsavedStatus, "Your question about the issued document has not been submitted.");
  assert.equal(arabic.clarificationUnsavedStatus, "لم يتم إرسال سؤالك عن المستند الصادر بعد.");
});

test("acknowledgement submits the current package and exact addendum versions", () => {
  const source = readFileSync(componentPath, "utf8");
  const acknowledgement = source.slice(source.indexOf("async function acknowledge("));

  assert.match(acknowledgement, /expected_concurrency_version:\s*packageData\.packageRecordVersion/);
  assert.match(acknowledgement, /business_version:\s*packageData\.packageBusinessVersion/);
  assert.match(acknowledgement, /addendum_version:\s*addendumVersion/);
  assert.doesNotMatch(acknowledgement, /expected_concurrency_version:\s*1\b/);
  assert.match(acknowledgement, /acknowledgementCommands\.current\.get\(number\) \?\? crypto\.randomUUID\(\)/);
  assert.match(acknowledgement, /Idempotency-Key": commandId/);
  assert.match(acknowledgement, /response\.status === 202 \|\| response\.status === 200/);
  assert.match(acknowledgement, /acknowledgementCommands\.current\.delete\(number\)/);
});

test("Owner addendum UI exposes explicit optional supersession and issued history in both locales", () => {
  const actions = readFileSync(ownerActionsPath, "utf8");
  const page = readFileSync(ownerPagePath, "utf8");
  const issuedDocumentsPage = readFileSync(issuedDocumentsPagePath, "utf8");
  const englishWorkspace = locale.dashboardMessages.en.workspace.documents;
  const arabicWorkspace = locale.dashboardMessages.ar.workspace.documents;
  const englishIssued = locale.dashboardMessages.en.issuedDocuments;
  const arabicIssued = locale.dashboardMessages.ar.issuedDocuments;

  assert.match(actions, /name="supersedes_number"/);
  assert.match(actions, /supersedes_number:\s*predecessorNumber/);
  assert.match(page, /workspace.publishedAddenda.map/);
  assert.match(page, /addendum.supersedesNumber/);
  assert.match(page, /permittedProjectDetails\(handle, workspace\.projectId\)/);
  assert.match(page, /project\.project\.settings\.timezone/);
  assert.match(page, /formatProjectDateTime\(workspace\.bidDeadline, locale, timeZone\)/);
  assert.match(englishWorkspace.addendaSupersedesLabel, /optional/i);
  assert.match(englishWorkspace.addendaHistoryTitle, /history/i);
  assert.match(englishWorkspace.addendaFileReference, /file reference/i);
  assert.match(englishIssued.documentOption, /\{kind\}.*\{number\}/);
  assert.match(arabicWorkspace.addendaSupersedesLabel, /اختياري/);
  assert.match(arabicWorkspace.addendaHistoryTitle, /سجل/);
  assert.match(arabicWorkspace.addendaFileReference, /مرجع الملف/);
  assert.match(arabicIssued.documentOption, /\{kind\}.*\{number\}/);
  assert.match(page, /<details className="text-muted-foreground text-xs">[\s\S]*?copy\.addendaFileReference[\s\S]*?document\.fileVersionId/);
  assert.match(actions, /name="file_version_ids"[\s\S]*?value=\{document\.fileVersionId\}/);
  assert.match(actions, /useUnsavedDashboardNavigation\(copy\.addendaLeaveUnsavedConfirm\)/);
  assert.match(actions, /onChange=\{\(\) => markDirty\(draftKey\)\}/);
  assert.match(actions, /clearDirty\(draftKey\)/);
  assert.match(actions, /commandId\.current\?\.fingerprint !== fingerprint/);
  assert.match(actions, /"Idempotency-Key": attempt\.id/);
  assert.match(actions, /<fieldset disabled=\{pending\} className="contents">/);
  assert.equal(englishWorkspace.addendaUnsavedStatus, "This addendum package has not been issued.");
  assert.equal(arabicWorkspace.addendaUnsavedStatus, "لم يتم إصدار حزمة الملحق بعد.");
  assert.match(issuedDocumentsPage, /<details className="text-muted-foreground text-xs">[\s\S]*?copy\.fileReference[\s\S]*?document\.fileVersionId/);
  assert.doesNotMatch(page, /<details[^>]*\bopen(?:=|\s|>)/);
  assert.doesNotMatch(actions, /<details[^>]*\bopen(?:=|\s|>)/);
  assert.doesNotMatch(issuedDocumentsPage, /<details[^>]*\bopen(?:=|\s|>)/);
});

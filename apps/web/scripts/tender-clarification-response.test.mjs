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
  "../src/app/(main)/dashboard/tenders/[tenderId]/documents/tender-clarification-response.tsx",
  import.meta.url,
);
const inboxPath = new URL(
  "../src/app/(main)/dashboard/tenders/[tenderId]/documents/tender-committee-clarification-inbox.tsx",
  import.meta.url,
);
const documentsPagePath = new URL(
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

const locale = loadTypescript(localePath);
const component = loadTypescript(componentPath, {
  "@/lib/i18n/dashboard-locale": { interpolate: locale.interpolate },
});

const response = {
  status: "scope_change_pending",
  answerText: "The owner must issue a numbered addendum.",
  reason: "This changes the published scope.",
  answeredAt: "2026-11-05T01:30:00Z",
};

test("clarification response shows localized status, answer time, and reason in English", () => {
  const html = renderToStaticMarkup(
    React.createElement(component.TenderClarificationResponse, {
      answeredAtLabel: "Nov 5, 2026, 3:30 AM",
      copy: locale.dashboardMessages.en.issuedDocuments,
      locale: "en",
      response,
    }),
  );

  assert.match(html, /Official response: Scope change pending/);
  assert.match(html, /The owner must issue a numbered addendum\./);
  assert.match(html, /Answered Nov 5, 2026, 3:30 AM/);
  assert.match(html, /Response reason: This changes the published scope\./);
  assert.doesNotMatch(html, /scope_change_pending/);
});

test("clarification response shows localized status, answer time, and reason in Arabic RTL", () => {
  const html = renderToStaticMarkup(
    React.createElement(component.TenderClarificationResponse, {
      answeredAtLabel: "٥ نوفمبر ٢٠٢٦، ٣:٣٠ ص",
      copy: locale.dashboardMessages.ar.issuedDocuments,
      locale: "ar",
      response,
    }),
  );

  assert.match(html, /dir="rtl" lang="ar"/);
  assert.match(html, /الرد الرسمي: تغيير النطاق قيد الانتظار/);
  assert.match(html, /تم الرد في ٥ نوفمبر ٢٠٢٦، ٣:٣٠ ص/);
  assert.match(html, /سبب الرد: This changes the published scope\./);
  assert.doesNotMatch(html, /Official response|Answered |Response reason|scope_change_pending/);
});

test("empty clarification reasons stay hidden", () => {
  const html = renderToStaticMarkup(
    React.createElement(component.TenderClarificationResponse, {
      answeredAtLabel: "Nov 5, 2026, 3:30 AM",
      copy: locale.dashboardMessages.en.issuedDocuments,
      locale: "en",
      response: { ...response, status: "answered", reason: null },
    }),
  );

  assert.doesNotMatch(html, /Response reason/);
});

test("shared-scope response stays pending in the Contractor inbox without exposing draft text", () => {
  const pageSource = readFileSync(documentsPagePath, "utf8");
  const localeSource = readFileSync(localePath, "utf8");
  assert.match(pageSource, /viewerRole === "requester" && item\.status === "scope_change_pending" && !item\.response/);
  assert.match(pageSource, /copy\.scopeChangePendingForRequester/);
  assert.match(localeSource, /scopeChangePendingForRequester: "A shared-scope change is pending\. Its response will appear here only if the Owner issues a numbered addendum\./);
  assert.match(localeSource, /scopeChangePendingForRequester: "يوجد تغيير مشترك في النطاق قيد الانتظار\. لن تظهر تفاصيل الرد هنا إلا إذا أصدر المالك ملحقًا مرقمًا\./);
});

test("committee deadline presentation uses the API anchor and monotonic elapsed time", () => {
  const source = readFileSync(inboxPath, "utf8");
  assert.match(source, /performance\.now\(\)/);
  assert.match(source, /epochMilliseconds: epochMilliseconds \+ performance\.now\(\) - startedAt/);
  assert.match(source, /deadlineEpoch <= serverNow/);
  assert.doesNotMatch(source, /Date\.now\(\)/);
});

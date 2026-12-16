import React from "react";

import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const localePath = new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url);
const inspectionRequestPath = new URL(
  "../src/app/(main)/dashboard/site/site-inspection-request-form.tsx",
  import.meta.url,
);
const inspectionRequestSource = readFileSync(inspectionRequestPath, "utf8");
const rfiFormPath = new URL("../src/app/(main)/dashboard/site/site-rfi-form.tsx", import.meta.url);
const rfiRoutingQueuePath = new URL("../src/app/(main)/dashboard/site/site-rfi-routing-queue.tsx", import.meta.url);
const sitePagePath = new URL("../src/app/(main)/dashboard/site/page.tsx", import.meta.url);
const rfiComposeSource = readFileSync(rfiFormPath, "utf8");
const contractId = "c3000000-0000-4000-8000-000000000001";
const workItemId = "c3000000-0000-4000-8000-000000000010";
const drawingId = "c3000000-0000-4000-8000-000000000013";
const evidenceId = "c3000000-0000-4000-8000-000000000054";

let hookStateValues = [];
let hookStateIndex = 0;

const testReact = {
  useCallback: (callback) => callback,
  useEffect: () => undefined,
  useMemo: (callback) => callback(),
  useRef: (initialValue) => ({ current: initialValue }),
  useState: (initialValue) => {
    const index = hookStateIndex++;
    return [index in hookStateValues ? hookStateValues[index] : initialValue, () => undefined];
  },
};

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

function element(name) {
  return ({ children, ...props }) => React.createElement(name, props, children);
}

const mocks = {
  react: testReact,
  "next/navigation": { useSearchParams: () => ({ get: (key) => (key === "contractId" ? contractId : null) }) },
  "@/components/ui/button": { Button: element("button") },
  "@/components/ui/card": {
    Card: element("section"),
    CardContent: element("div"),
    CardDescription: element("p"),
    CardHeader: element("header"),
    CardTitle: element("h2"),
  },
  "@/components/ui/input": { Input: element("input") },
  "@/components/file-drop-input": { FileDropInput: element("input") },
  "@/components/ui/label": { Label: element("label") },
  "@/components/ui/native-select": { NativeSelect: element("select") },
  "@/components/ui/textarea": { Textarea: element("textarea") },
  "./site-inspection-assistant": { SiteInspectionAssistant: () => null },
  // Spec 351: Snap and speak on the RFI form; not exercised by these render checks.
  "./assistant-review-card": { AssistantReviewCard: () => null },
  "./site-assistant-copy": {
    siteAssistantCopy: Object.fromEntries(
      ["en", "ar"].map((locale) => [
        locale,
        { rows: { area: "", workItem: "", drawing: "", activity: "", typeAndWindow: "" }, noWindow: "" },
      ]),
    ),
    issueAssistantCopy: { rfi: { en: {}, ar: {} }, ncr: { en: {}, ar: {} } },
  },
  "./site-voice-notes": {
    SiteVoiceNoteRecorder: () => null,
    saveSiteVoiceNotes: async ({ notes }) => notes,
    siteVoiceNoteCopy: { en: { uploadFailed: "" }, ar: { uploadFailed: "" } },
  },
  "@/components/voice-textarea": { VoiceTextarea: element("textarea") },
  // Spec 347 offline saving: not exercised by these render checks.
  "@/lib/offline/client": {
    keepSiteList: async () => {},
    phoneIsOffline: () => false,
    queueOutboxItem: async () => true,
    readSiteList: async () => null,
  },
  "./site-inspection-offline.mjs": { inspectionOutboxItem: () => ({}), isOfflineError: () => false },
  "./site-outbox-copy": { siteOutboxCopy: { en: {}, ar: {} } },
  "./drawing-markup/markup-handoff": {
    fillHandoff: () => "",
    handoffPictureFile: async () => null,
    markupHandoffCopy: { en: { pictureAttached: "" }, ar: { pictureAttached: "" } },
    takeMarkupHandoff: () => null,
  },
  "./drawing-markup/pin-picture-preview": { PinPicturePreview: () => null },
  "@/lib/agent-fill": { useAgentFill: () => undefined },
  "@/lib/hooks/use-unsaved-dashboard-navigation": {
    useUnsavedDashboardNavigation: () => ({
      hasUnsavedChanges: false,
      markDirty: () => undefined,
      clearDirty: () => undefined,
      dirtyForms: new Set(),
    }),
  },
};

const { dashboardMessages: messages, interpolate } = loadTypescript(localePath);
mocks["@/lib/i18n/dashboard-locale"] = { dashboardMessages: messages, interpolate };
mocks["@/lib/i18n/project-date"] = loadTypescript(new URL("../src/lib/i18n/project-date.ts", import.meta.url));
const { SiteInspectionRequestForm } = loadTypescript(inspectionRequestPath, mocks);
const { SiteRfiForm } = loadTypescript(rfiFormPath, mocks);
const { SiteRfiRoutingQueue } = loadTypescript(rfiRoutingQueuePath, mocks);

function renderWithState(component, locale, values, timeZone = "UTC") {
  hookStateValues = values;
  hookStateIndex = 0;
  return component({ locale, timeZone });
}

function findElement(element, predicate) {
  if (!element || typeof element !== "object") return null;
  if (predicate(element)) return element;
  const children = element.props?.children;
  for (const child of Array.isArray(children) ? children : [children]) {
    const found = findElement(child, predicate);
    if (found) return found;
  }
  return null;
}

const drawing = {
  id: drawingId,
  businessVersion: 3,
  drawingNumber: "A-101",
  title: "Foundation plan",
  discipline: "Architecture",
};

const workItem = {
  id: workItemId,
  itemCode: "BOQ-01",
  description: "Foundation concrete",
  discipline: "Architecture",
  unit: "m3",
  location: "Grid A2",
  drawings: [drawing],
};

function inspectionReadyState() {
  return [
    "ready",
    [workItem],
    [],
    [],
    "",
    "",
    // The selected work item is keyed with its Site trade: an MEP BOQ line is offered once per trade.
    `${workItemId}:${workItem.discipline}`,
    drawingId,
    "Foundation pour complete",
    "Grid A2",
    "",
    "",
    "standard",
    null,
    "",
    "",
    "",
    evidenceId,
    false,
    false,
    "",
  ];
}

function rfiReadyState() {
  return [
    "ready",
    [drawing],
    drawingId,
    "Foundation plan clarification",
    "Please confirm the reinforcement detail at grid A2.",
    null,
    "",
    "",
    "",
    "",
    false,
    false,
    "",
  ];
}

function rfiRoutingReadyState(items = [], accounts = []) {
  return ["ready", items, accounts, {}, {}, "", ""];
}

for (const locale of ["en", "ar"]) {
  test(`RFI routing loading state renders localized copy and direction in ${locale}`, () => {
    const copy = messages[locale].siteInspection.rfiRouting;
    assert.ok(copy, "RFI routing copy exists in the dashboard dictionary");
    if (!copy) return;

    const html = renderToStaticMarkup(renderWithState(SiteRfiRoutingQueue, locale, ["loading"]));
    assert.match(html, new RegExp(`lang="${locale}"`));
    assert.match(html, new RegExp(`dir="${locale === "ar" ? "rtl" : "ltr"}"`));
    assert.ok(html.includes(copy.title));
    assert.ok(html.includes(copy.loading));
    if (locale === "ar") assert.doesNotMatch(html, /Questions to route|Loading submitted questions/);
  });

  test(`RFI routing empty state renders localized copy in ${locale}`, () => {
    const copy = messages[locale].siteInspection.rfiRouting;
    assert.ok(copy, "RFI routing copy exists in the dashboard dictionary");
    if (!copy) return;

    const html = renderToStaticMarkup(renderWithState(SiteRfiRoutingQueue, locale, rfiRoutingReadyState()));
    assert.ok(html.includes(copy.empty));
    if (locale === "ar") assert.doesNotMatch(html, /No submitted questions are waiting/);
  });

  test(`RFI routing item preserves entered content and formats date/count in ${locale}`, () => {
    const copy = messages[locale].siteInspection.rfiRouting;
    assert.ok(copy, "RFI routing copy exists in the dashboard dictionary");
    if (!copy) return;

    const item = {
      id: "c3000000-0000-4000-8000-000000000071",
      businessVersion: 2,
      subject: "Foundation plan clarification",
      question: "Please confirm the reinforcement detail at grid A2.",
      attachmentCount: 2,
      submittedAt: "2026-10-30T10:20:00Z",
    };
    const account = { id: "c3000000-0000-4000-8000-000000000072", label: "Synthetic Site Engineer" };
    const html = renderToStaticMarkup(
      renderWithState(SiteRfiRoutingQueue, locale, rfiRoutingReadyState([item], [account])),
    );
    const formatterLocale = locale === "ar" ? "ar-EG" : "en-GB";
    const formattedDate = new Intl.DateTimeFormat(formatterLocale, {
      timeZone: "UTC",
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(item.submittedAt));
    const formattedCount = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB").format(item.attachmentCount);

    assert.ok(html.includes(item.subject));
    assert.ok(html.includes(item.question));
    assert.ok(html.includes(account.label));
    assert.ok(html.includes(formattedDate));
    assert.ok(html.includes(formattedCount));
    for (const label of [
      interpolate(copy.submittedAt, { date: formattedDate }),
      interpolate(copy.attachments, { count: formattedCount }),
      copy.assignTo,
      copy.routeQuestion,
    ]) {
      assert.ok(html.includes(label), `routing item includes ${label}`);
    }
    if (locale === "ar") assert.doesNotMatch(html, /Assign to|Route question|supporting file/);
  });

  test(`inspection request loading state renders localized copy in ${locale}`, () => {
    const copy = messages[locale].siteInspection.request;
    assert.ok(copy, "inspection-request copy exists in the dashboard dictionary");
    const html = renderToStaticMarkup(renderWithState(SiteInspectionRequestForm, locale, ["loading"]));
    assert.match(html, new RegExp(`lang="${locale}"`));
    assert.match(html, new RegExp(`dir="${locale === "ar" ? "rtl" : "ltr"}"`));
    assert.ok(html.includes(copy.title));
    assert.ok(html.includes(copy.loading));
    if (locale === "ar") assert.doesNotMatch(html, /Inspection request|Loading contract work/);
  });

  test(`RFI compose loading state renders localized copy in ${locale}`, () => {
    const copy = messages[locale].siteInspection.rfiCompose;
    assert.ok(copy, "RFI-compose copy exists in the dashboard dictionary");
    const html = renderToStaticMarkup(renderWithState(SiteRfiForm, locale, ["loading"]));
    assert.match(html, new RegExp(`lang="${locale}"`));
    assert.match(html, new RegExp(`dir="${locale === "ar" ? "rtl" : "ltr"}"`));
    assert.ok(html.includes(copy.title));
    assert.ok(html.includes(copy.loading));
    if (locale === "ar") assert.doesNotMatch(html, /Ask a Site question|Loading current drawing sources/);
  });

  test(`inspection request ready form renders localized labels in ${locale}`, () => {
    const copy = messages[locale].siteInspection.request;
    const html = renderToStaticMarkup(renderWithState(SiteInspectionRequestForm, locale, inspectionReadyState()));
    for (const label of [
      copy.formTitle,
      copy.description,
      copy.workItem,
      copy.approvedDrawing,
      copy.locationGrid,
      copy.proposedWindow,
      copy.proposedWindowHelp,
      copy.windowStart,
      copy.windowEnd,
      copy.activity,
      copy.inspectionType,
      copy.completedWorkPhoto,
    ]) {
      assert.ok(html.includes(label), `ready form includes ${label}`);
    }
    assert.match(html, new RegExp(`lang="${locale}"`));
    assert.match(html, new RegExp(`dir="${locale === "ar" ? "rtl" : "ltr"}"`));
    assert.ok(!html.includes(copy.unsavedChanges), "clean inspection form does not show unsaved status");
    if (locale === "ar") assert.doesNotMatch(html, /Completed work photo|Approved drawing|Inspection type/);
  });

  test(`RFI compose ready form renders localized labels in ${locale}`, () => {
    const copy = messages[locale].siteInspection.rfiCompose;
    const html = renderToStaticMarkup(renderWithState(SiteRfiForm, locale, rfiReadyState()));
    for (const label of [
      copy.title,
      copy.description,
      copy.relatedDrawing,
      copy.subject,
      copy.question,
      copy.supportingFile,
    ]) {
      assert.ok(html.includes(label), `ready form includes ${label}`);
    }
    assert.match(html, new RegExp(`lang="${locale}"`));
    assert.match(html, new RegExp(`dir="${locale === "ar" ? "rtl" : "ltr"}"`));
    assert.ok(html.includes(copy.unsavedChanges) === false, "clean form does not show the unsaved status");
    if (locale === "ar") assert.doesNotMatch(html, /Ask a Site question|Related drawing|Supporting file/);
  });

  test(`inspection request keeps entered values in the submission payload in ${locale}`, async () => {
    let captured;
    const previousFetch = globalThis.fetch;
    globalThis.fetch = async (url, options) => {
      captured = { url, options };
      return new Response("{}", { status: 200 });
    };
    try {
      const tree = renderWithState(SiteInspectionRequestForm, locale, inspectionReadyState());
      const form = findElement(tree, (element) => element.type === "form");
      assert.ok(form, "ready inspection form exists");
      await form.props.onSubmit({ preventDefault: () => undefined });
      const payload = JSON.parse(captured.options.body);
      assert.equal(captured.url, `/api/contracts/${contractId}/site-inspections/submit`);
      assert.equal(payload.workItemId, workItemId);
      assert.equal(payload.drawingId, drawingId);
      assert.equal(payload.drawingBusinessVersion, 3);
      assert.deepEqual(payload.evidenceFileVersionIds, [evidenceId]);
      assert.equal(payload.locationGrid, "Grid A2");
      assert.equal(payload.activity, "Foundation pour complete");
      assert.equal(payload.discipline, "Architecture");
      assert.equal(payload.inspectionType, "standard");
      assert.equal("inspectionWindow" in payload, false);
      assert.match(payload.inspectionId, /^[0-9a-f-]{36}$/i);
      assert.match(payload.commandId, /^[0-9a-f-]{36}$/i);
    } finally {
      globalThis.fetch = previousFetch;
    }
  });

  test(`inspection request submits both optional proposed window dates in ${locale}`, async () => {
    let captured;
    const previousFetch = globalThis.fetch;
    globalThis.fetch = async (url, options) => {
      captured = { url, options };
      return new Response("{}", { status: 200 });
    };
    try {
      const state = inspectionReadyState();
      state[10] = "2026-11-14";
      state[11] = "2026-11-16";
      const tree = renderWithState(SiteInspectionRequestForm, locale, state);
      const form = findElement(tree, (element) => element.type === "form");
      assert.ok(form, "ready inspection form exists");
      await form.props.onSubmit({ preventDefault: () => undefined });
      const payload = JSON.parse(captured.options.body);
      assert.deepEqual(payload.inspectionWindow, { startDate: "2026-11-14", endDate: "2026-11-16" });
    } finally {
      globalThis.fetch = previousFetch;
    }
  });

  test(`RFI compose keeps entered text and exact drawing reference in the submission payload in ${locale}`, async () => {
    let captured;
    const previousFetch = globalThis.fetch;
    globalThis.fetch = async (url, options) => {
      captured = { url, options };
      return new Response("{}", { status: 200 });
    };
    try {
      const tree = renderWithState(SiteRfiForm, locale, rfiReadyState());
      const form = findElement(tree, (element) => element.type === "form");
      assert.ok(form, "ready RFI form exists");
      form.props.onSubmit({ preventDefault: () => undefined });
      const payload = JSON.parse(captured.options.body);
      assert.equal(captured.url, `/api/contracts/${contractId}/site-rfis/submit`);
      assert.equal(payload.subject, "Foundation plan clarification");
      assert.equal(payload.question, "Please confirm the reinforcement detail at grid A2.");
      assert.equal(payload.drawingId, drawingId);
      assert.equal(payload.drawingBusinessVersion, 3);
      assert.deepEqual(payload.attachmentFileVersionIds, []);
      assert.match(payload.rfiId, /^[0-9a-f-]{36}$/i);
      assert.match(payload.commandId, /^[0-9a-f-]{36}$/i);
    } finally {
      globalThis.fetch = previousFetch;
    }
  });
}

test("Site page passes the active locale into both request forms", () => {
  const page = readFileSync(sitePagePath, "utf8");
  assert.match(page, /<SiteInspectionRequestForm locale=\{locale\} timeZone=\{timeZone\}\s*\/>/);
  assert.match(page, /<SiteRfiForm locale=\{locale\}\s*\/>/);
  assert.match(page, /<SiteRfiRoutingQueue locale=\{locale\} timeZone=\{timeZone\}\s*\/>/);
});

test("inspection request protects drafts and preserves retry after uncertain outcomes", () => {
  assert.match(inspectionRequestSource, /useUnsavedDashboardNavigation\(copy\.leaveUnsavedConfirm\)/);
  assert.match(inspectionRequestSource, /onChange=\{\(\) => navigation\.markDirty\("site-inspection-request"\)\}/);
  assert.match(
    inspectionRequestSource,
    /if \(response\.ok\) \{\s*setSubmitted\(true\);\s*navigation\.clearDirty\("site-inspection-request"\);/,
  );
  assert.match(
    inspectionRequestSource,
    // Spec 347: a lost connection keeps the request on the phone; anything else still says "interrupted".
    /catch \(error\) \{\s*if \(isOfflineError\(error, navigator\.onLine\)\) await keepOnPhone\(\);\s*else setMessage\(copy\.messages\.interrupted\);\s*\} finally \{\s*setBusy\(false\);/,
  );
  assert.match(
    inspectionRequestSource,
    /if \(requiresExactRfiAnswer && !selectedRfiAnswer\) \{[\s\S]*?return;\s*\}\s*setBusy\(true\)/,
  );
  assert.ok(messages.en.siteInspection.request.unsavedChanges);
  assert.ok(messages.ar.siteInspection.request.unsavedChanges);
  assert.ok(messages.en.siteInspection.request.leaveUnsavedConfirm);
  assert.ok(messages.ar.siteInspection.request.leaveUnsavedConfirm);
  assert.ok(messages.en.siteInspection.request.messages.interrupted);
  assert.ok(messages.ar.siteInspection.request.messages.interrupted);
});

test("RFI composer guards drafts and clears only after explicit reset or a confirmed receipt", () => {
  assert.match(rfiComposeSource, /useUnsavedDashboardNavigation\(copy\.leaveUnsavedConfirm\)/);
  assert.match(rfiComposeSource, /onChange=\{\(\) => navigation\.markDirty\("site-rfi-compose"\)\}/);
  assert.match(rfiComposeSource, /navigation\.clearDirty\("site-rfi-compose"\)/);
  assert.match(rfiComposeSource, /const fileInputRef = useRef<HTMLInputElement \| null>\(null\)/);
  assert.match(
    rfiComposeSource,
    /function reset\(\) \{[\s\S]*?fileInputRef\.current\.value = "";[\s\S]*?setFile\(null\);/,
  );
  assert.match(rfiComposeSource, /<FileDropInput\s+ref=\{fileInputRef\}\s+id="site-rfi-attachment"\s+type="file"/);
  assert.match(
    rfiComposeSource,
    /if \(!evidenceId && file\) \{\s*const body = new FormData\(\);\s*body\.append\("file", file, file\.name\);/,
  );
  assert.match(
    rfiComposeSource,
    /if \(response\.ok\) \{\s*setSubmitted\(true\);\s*setMessage\(copy\.messages\.submitted\);\s*navigation\.clearDirty\("site-rfi-compose"\)/,
  );
  assert.match(rfiComposeSource, /navigation\.hasUnsavedChanges \? \([\s\S]*?<p role="status"/);
  assert.ok(messages.en.siteInspection.rfiCompose.unsavedChanges);
  assert.ok(messages.ar.siteInspection.rfiCompose.unsavedChanges);
  assert.ok(messages.en.siteInspection.rfiCompose.leaveUnsavedConfirm);
  assert.ok(messages.ar.siteInspection.rfiCompose.leaveUnsavedConfirm);
});

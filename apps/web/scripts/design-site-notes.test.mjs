import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { readDrawingRevisionPage } from "./drawing-revision-page-source.mjs";

import {
  addDesignRevisionSiteNote,
  loadDesignRevisionSiteNotes,
  withdrawDesignRevisionSiteNote,
} from "../src/server/auth/dashboard-data.mjs";

// Spec 300 phase 2: site-attention notes on one exact Design revision.

const projectId = "00000000-0000-4000-8000-000000000001";
const drawingId = "00000000-0000-4000-8000-000000000002";
const revisionId = "00000000-0000-4000-8000-000000000003";
const noteId = "00000000-0000-4000-8000-000000000004";
const commandId = "00000000-0000-4000-8000-000000000005";
const accountId = "00000000-0000-4000-8000-000000000006";
const session = {
  access_token: "server-token",
  refresh_token: "refresh-token",
  access_token_id: "access-id",
  access_token_expires_at: "2030-01-01T00:00:00.000Z",
  refresh_token_expires_at: null,
  expires_in: 300,
};

function wire(overrides = {}) {
  return {
    note_id: noteId,
    revision_id: revisionId,
    category: "coordination",
    title: "Column C4 offset",
    body: "Confirm the offset before setting out.",
    anchor: { x: 12.5, y: -3, z: 0 },
    status: "active",
    created_by_customer_account_id: accountId,
    created_at: "2026-12-02T10:00:00+00:00",
    withdrawn_at: null,
    withdraw_reason: null,
    record_version: 1,
    ...overrides,
  };
}

function json(status, body) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

function deps(extra) {
  return {
    getSessionCredentials: async () => session,
    refreshTokens: async () => null,
    rotateSession: async () => false,
    now: () => Date.parse("2029-01-01T00:00:00.000Z"),
    ...extra,
  };
}

test("listing maps notes and the caller's authority and rejects malformed or foreign notes", async () => {
  const ok = await loadDesignRevisionSiteNotes(
    "handle",
    deps({ requestDesignSiteNotes: async () => json(200, { data: { can_manage: true, notes: [wire(), wire({ note_id: commandId, anchor: null })] } }) }),
    projectId,
    drawingId,
    revisionId,
  );
  assert.equal(ok.status, "ok");
  assert.equal(ok.canManage, true);
  assert.deepEqual(ok.notes[0].anchor, { x: 12.5, y: -3, z: 0 });
  assert.equal(ok.notes[1].anchor, null);

  const bad = [
    { data: { can_manage: "yes", notes: [] } },
    { data: { can_manage: false, notes: [wire({ category: "gossip" })] } },
    { data: { can_manage: false, notes: [wire({ revision_id: drawingId })] } },
    { data: { can_manage: false, notes: [wire({ anchor: { x: 1, y: 2 } })] } },
    { data: { can_manage: false, notes: [wire({ status: "withdrawn" })] } },
    { data: { can_manage: false, notes: [wire({ status: "active", withdrawn_at: "2026-12-02T11:00:00+00:00" })] } },
  ];
  for (const body of bad) {
    const result = await loadDesignRevisionSiteNotes(
      "handle",
      deps({ requestDesignSiteNotes: async () => json(200, body) }),
      projectId,
      drawingId,
      revisionId,
    );
    assert.deepEqual(result, { status: "unavailable" }, JSON.stringify(body));
  }

  for (const [httpStatus, expected] of [[403, "denied"], [404, "inaccessible"], [503, "unavailable"]]) {
    const result = await loadDesignRevisionSiteNotes(
      "handle",
      deps({ requestDesignSiteNotes: async () => json(httpStatus, {}) }),
      projectId,
      drawingId,
      revisionId,
    );
    assert.equal(result.status, expected);
  }
  assert.deepEqual(await loadDesignRevisionSiteNotes("handle", deps({}), "nope", drawingId, revisionId), { status: "inaccessible" });
});

test("adding sends only the exact fields, classifies created, replayed and refusals", async () => {
  const sent = [];
  const input = { projectId, drawingId, revisionId, commandId, category: "safety", title: "Edge protection", body: "Fit before pour." };
  const created = await addDesignRevisionSiteNote(
    "handle",
    deps({
      requestAddDesignSiteNote: async (...args) => {
        sent.push(args);
        return json(201, { data: { note: wire({ category: "safety", title: "Edge protection", body: "Fit before pour.", anchor: null }) } });
      },
    }),
    input,
  );
  assert.equal(created.status, "created");
  assert.deepEqual(sent[0].slice(1), [
    projectId,
    drawingId,
    revisionId,
    { command_id: commandId, category: "safety", title: "Edge protection", body: "Fit before pour.", anchor: null },
  ]);

  const replayed = await addDesignRevisionSiteNote("handle", deps({ requestAddDesignSiteNote: async () => json(200, { data: { note: wire() } }) }), input);
  assert.equal(replayed.status, "replayed");

  for (const [httpStatus, expected] of [[403, "denied"], [409, "conflict"], [422, "invalid"], [404, "inaccessible"], [500, "unavailable"]]) {
    const result = await addDesignRevisionSiteNote("handle", deps({ requestAddDesignSiteNote: async () => json(httpStatus, {}) }), input);
    assert.equal(result.status, expected);
  }
  assert.equal((await addDesignRevisionSiteNote("handle", deps({}), { ...input, commandId: "x" })).status, "invalid");
  const foreign = await addDesignRevisionSiteNote(
    "handle",
    deps({ requestAddDesignSiteNote: async () => json(201, { data: { note: wire({ revision_id: drawingId }) } }) }),
    input,
  );
  assert.equal(foreign.status, "unavailable");
});

test("withdrawing returns the updated note and needs an exact tuple", async () => {
  const sent = [];
  const withdrawn = await withdrawDesignRevisionSiteNote(
    "handle",
    deps({
      requestWithdrawDesignSiteNote: async (...args) => {
        sent.push(args);
        return json(200, { data: { note: wire({ status: "withdrawn", withdrawn_at: "2026-12-02T11:00:00+00:00", withdraw_reason: "Resolved", record_version: 2 }) } });
      },
    }),
    { projectId, drawingId, revisionId, noteId, reason: "Resolved" },
  );
  assert.equal(withdrawn.status, "withdrawn");
  assert.equal(withdrawn.note.withdrawReason, "Resolved");
  assert.deepEqual(sent[0].slice(1), [projectId, drawingId, revisionId, noteId, { reason: "Resolved" }]);
  assert.equal((await withdrawDesignRevisionSiteNote("handle", deps({}), { projectId, drawingId, revisionId, noteId: "x", reason: "r" })).status, "invalid");
});

test("routes require session, CSRF and exact fields; the panel keeps drafts guarded and localized", async () => {
  const root = new URL("../src/", import.meta.url);
  const api = "app/api/design/projects/[projectId]/drawings/[drawingId]/revisions/[revisionId]/site-notes/";
  const revisions = "app/(main)/dashboard/projects/[projectId]/design/drawings/[drawingId]/revisions/";
  const toolsSource = await readFile(new URL(`${revisions}revision-site-tools.tsx`, root), "utf8");
  assert.match(toolsSource, /<SiteNotesPanel/);
  assert.match(toolsSource, /<DesignRevisionDrawingViewer/);
  const [list, withdraw, tools, viewer, locale, page] = await Promise.all([
    readFile(new URL(`${api}route.ts`, root), "utf8"),
    readFile(new URL(`${api}[noteId]/withdraw/route.ts`, root), "utf8"),
    readFile(new URL("app/(main)/dashboard/_components/site-notes-panel.tsx", root), "utf8"),
    readFile(new URL(`${revisions}drawing-viewer.tsx`, root), "utf8"),
    readFile(new URL("lib/i18n/dashboard-locale.ts", root), "utf8"),
    readDrawingRevisionPage(),
  ]);

  for (const source of [list, withdraw]) {
    assert.match(source, /requestHasTrustedOrigin\(request\) \|\| !requestHasValidCsrf\(request\)/);
    assert.match(source, /Cache-Control": "private, no-store, max-age=0"/);
    assert.match(source, /UUID\.test\(value\)/);
  }
  assert.match(list, /\["command_id", "category", "title", "body", "anchor"\]/);
  assert.match(withdraw, /key !== "reason"/);

  assert.match(tools, /useUnsavedDashboardNavigation\(copy\.leaveUnsavedConfirm\)/);
  assert.match(tools, /X-CSRF-Token/);
  assert.match(tools, /crypto\.randomUUID\(\)/);
  assert.match(tools, /clearDirty\(dirtyKey\)/);
  assert.doesNotMatch(tools, /localStorage|sessionStorage/);
  assert.match(viewer, /clientToWorld/);
  assert.match(viewer, /worldToClient/);
  // A cancelled frame handle left in the ref would stop every later pin redraw.
  assert.match(viewer, /cancelAnimationFrame\(animationFrame\.current\);[\s\S]*?animationFrame\.current = null;/);
  assert.match(page, /<DesignRevisionSiteTools/);
  assert.match(page, /notesCopy=\{copy\.siteNotes\}/);

  const keys = [
    "open", "close", "countLabel", "loading", "loadFailed", "accessChanged", "empty", "readOnly", "categories", "categoryLabel",
    "titleLabel", "bodyLabel", "noteNumber", "pinned", "notPinned", "showOnDrawing", "addHeading", "placePin", "cancelPlacing",
    "pinPlaced", "clearPin", "openViewerToPin", "add", "adding", "addFailed", "denied", "conflict", "invalid", "refreshSession",
    "withdraw", "withdrawReason", "withdrawConfirm", "cancel", "withdrawn", "withdrawnReason", "unsavedChanges", "leaveUnsavedConfirm",
  ];
  for (const key of keys) {
    assert.equal(
      (locale.match(new RegExp(`siteNotes: \\{[\\s\\S]*?\\n            ${key}:`, "g")) ?? []).length,
      2,
      `siteNotes copy key ${key} must exist in English and Arabic`,
    );
  }
});

// Resident Engineer and site readers: the same notes through the contract's current field drawing.
import {
  addFieldDrawingSiteNote,
  loadFieldDrawingSiteNotes,
  withdrawFieldDrawingSiteNote,
} from "../src/server/auth/dashboard-data.mjs";

const contractId = "00000000-0000-4000-8000-0000000000a1";
const shopDrawingId = "00000000-0000-4000-8000-0000000000a2";

test("field drawing notes map the caller's authority and keep one design revision", async () => {
  const ok = await loadFieldDrawingSiteNotes(
    "handle",
    deps({ requestFieldDrawingSiteNotes: async () => json(200, { data: { can_manage: true, notes: [wire(), wire({ note_id: commandId })] } }) }),
    contractId,
    shopDrawingId,
  );
  assert.equal(ok.status, "ok");
  assert.equal(ok.canManage, true);
  assert.equal(ok.notes.length, 2);

  const mixed = await loadFieldDrawingSiteNotes(
    "handle",
    deps({ requestFieldDrawingSiteNotes: async () => json(200, { data: { can_manage: false, notes: [wire(), wire({ note_id: commandId, revision_id: drawingId })] } }) }),
    contractId,
    shopDrawingId,
  );
  assert.deepEqual(mixed, { status: "unavailable" });

  for (const [httpStatus, expected] of [[403, "denied"], [404, "inaccessible"], [500, "unavailable"]]) {
    const result = await loadFieldDrawingSiteNotes("handle", deps({ requestFieldDrawingSiteNotes: async () => json(httpStatus, {}) }), contractId, shopDrawingId);
    assert.equal(result.status, expected);
  }
  assert.deepEqual(await loadFieldDrawingSiteNotes("handle", deps({}), "nope", shopDrawingId), { status: "inaccessible" });
});

test("field drawing add and withdraw send only exact fields and never an anchor", async () => {
  const sent = [];
  const created = await addFieldDrawingSiteNote(
    "handle",
    deps({
      requestAddFieldDrawingSiteNote: async (...args) => {
        sent.push(args);
        return json(201, { data: { note: wire({ anchor: null }) } });
      },
    }),
    { contractId, shopDrawingId, commandId, category: "sequence", title: "Pour order", body: "Pour the north bay first.", anchor: { x: 1, y: 2, z: 3 } },
  );
  assert.equal(created.status, "created");
  assert.deepEqual(sent[0].slice(1), [
    contractId,
    shopDrawingId,
    { command_id: commandId, category: "sequence", title: "Pour order", body: "Pour the north bay first." },
  ]);

  for (const [httpStatus, expected] of [[403, "denied"], [409, "conflict"], [422, "invalid"], [404, "inaccessible"]]) {
    const result = await addFieldDrawingSiteNote(
      "handle",
      deps({ requestAddFieldDrawingSiteNote: async () => json(httpStatus, {}) }),
      { contractId, shopDrawingId, commandId, category: "other", title: "t", body: "b" },
    );
    assert.equal(result.status, expected);
  }
  assert.equal((await addFieldDrawingSiteNote("handle", deps({}), { contractId, shopDrawingId, commandId: "x", category: "other", title: "t", body: "b" })).status, "invalid");

  const withdrawn = await withdrawFieldDrawingSiteNote(
    "handle",
    deps({
      requestWithdrawFieldDrawingSiteNote: async (...args) => {
        sent.push(args);
        return json(200, { data: { note: wire({ status: "withdrawn", withdrawn_at: "2026-12-02T11:00:00+00:00", withdraw_reason: "Done", record_version: 2 }) } });
      },
    }),
    { contractId, shopDrawingId, noteId, reason: "Done" },
  );
  assert.equal(withdrawn.status, "withdrawn");
  assert.deepEqual(sent[1].slice(1), [contractId, shopDrawingId, noteId, { reason: "Done" }]);
});

test("field drawing routes and the handover card keep notes private, exact and unpinned", async () => {
  const root = new URL("../src/", import.meta.url);
  const api = "app/api/contracts/[contractId]/field-documents/[shopDrawingId]/site-notes/";
  const [list, withdraw, handover] = await Promise.all([
    readFile(new URL(`${api}route.ts`, root), "utf8"),
    readFile(new URL(`${api}[noteId]/withdraw/route.ts`, root), "utf8"),
    readFile(new URL("app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/handover/page.tsx", root), "utf8"),
  ]);
  for (const source of [list, withdraw]) {
    assert.match(source, /requestHasTrustedOrigin\(request\) \|\| !requestHasValidCsrf\(request\)/);
    assert.match(source, /Cache-Control": "private, no-store, max-age=0"/);
    assert.match(source, /UUID\.test\(value\)/);
  }
  assert.match(list, /\["command_id", "category", "title", "body"\]/);
  assert.doesNotMatch(list, /anchor"\]\.includes|"anchor",/);
  assert.match(withdraw, /key !== "reason"/);
  assert.match(handover, /<SiteNotesPanel/);
  assert.match(handover, /field-documents\/\$\{encodeURIComponent\(document\.shopDrawingId\)\}\/site-notes/);
});

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  commentCountsByDrawing,
  firstGateBlocker,
  freezeBlockersByDrawing,
  frozenDrawingIds,
  latestRevision,
} from "../src/app/(main)/dashboard/projects/[projectId]/design/drawings-overview.mjs";

const root = new URL("../src/", import.meta.url);
const source = (path) => readFile(new URL(path, root), "utf8");

const readiness = {
  ready: false,
  missing: ["mep", "civil"],
  blockers: [
    {
      discipline: "mep",
      reasons: [
        {
          type: "freeze-conditions-blocked",
          blockers: [
            { type: "drawing-not-approved", drawingId: "d1", drawingNumber: "M-101", currentRevisionId: null, currentRevisionStatus: "draft" },
            { type: "major-comment-not-closed", drawingId: "d1", drawingNumber: "M-101", commentId: "c1", commentState: "open" },
            { type: "major-comment-not-closed", drawingId: "d2", drawingNumber: "M-102", commentId: "c2", commentState: "disputed" },
          ],
        },
      ],
    },
    { discipline: "civil", reasons: [{ type: "package-missing" }] },
  ],
  freezeRefs: [
    {
      discipline: "architectural",
      package: { recordType: "design.discipline-package", recordId: "p1", businessVersion: 2 },
      includedRevisions: [{ drawingId: "a1", revisionId: "r1", businessVersion: 3, fileVersionId: "f1" }],
    },
  ],
  packages: [],
};

test("latest revision is the newest one nothing has superseded", () => {
  assert.equal(latestRevision([]), null);
  assert.equal(latestRevision(null), null);
  const p01 = { revisionId: "1", revisionCode: "P01", supersededBy: { revisionId: "2", revisionCode: "P02" }, businessVersion: 5, createdAt: "2026-12-01" };
  const p02 = { revisionId: "2", revisionCode: "P02", supersededBy: null, businessVersion: 2, createdAt: "2026-12-05" };
  assert.equal(latestRevision([p01, p02]).revisionCode, "P02");
});

test("register flags only drawings the readiness record names, and frozen drawings only from freeze records", () => {
  const blockers = freezeBlockersByDrawing(readiness);
  assert.deepEqual(blockers.get("d1"), { notApproved: true, openMajorComments: 1 });
  assert.deepEqual(blockers.get("d2"), { notApproved: false, openMajorComments: 1 });
  assert.equal(blockers.has("a1"), false);
  assert.deepEqual([...frozenDrawingIds(readiness)], ["a1"]);
  assert.equal(freezeBlockersByDrawing(null).size, 0);
});

test("a consultant reply or resolved state is not closure: only closed comments count as closed", () => {
  const counts = commentCountsByDrawing([
    { drawingId: "d1", classification: "major", state: "resolved" },
    { drawingId: "d1", classification: "major", state: "closed" },
    { drawingId: "d1", classification: "minor", state: "open" },
  ]);
  assert.deepEqual(counts.get("d1"), { majorOpen: 1, minorOpen: 1, closed: 1 });
});

test("gate banner points at the first named blocker, else the first blocked discipline", () => {
  assert.deepEqual(firstGateBlocker(readiness), {
    discipline: "mep",
    reason: "freeze-conditions-blocked",
    drawingNumber: "M-101",
    blockerType: "drawing-not-approved",
  });
  assert.deepEqual(firstGateBlocker({ blockers: [{ discipline: "civil", reasons: [{ type: "package-missing" }] }] }), {
    discipline: "civil",
    reason: "package-missing",
    drawingNumber: null,
    blockerType: null,
  });
  assert.equal(firstGateBlocker({ blockers: [] }), null);
});

test("Drawings page follows the Stitch W-02 order and keeps every existing panel", async () => {
  const [page, locales] = await Promise.all([
    source("app/(main)/dashboard/projects/[projectId]/design/page.tsx"),
    source("lib/i18n/dashboard-locale.ts"),
  ]);
  const order = [
    "<WorkspaceHeader",
    "<TenderGateBanner",
    "<DisciplineStrip",
    '<Card id="register"',
    "<DrawingRegistrationForm",
    '<div id="readiness"',
    "<TransmittalRevisionSection",
    "<ConceptGateSettings",
    "<DesignTeamPanel",
  ];
  let last = -1;
  for (const marker of order) {
    const at = page.indexOf(marker);
    assert.ok(at > last, `${marker} is in order`);
    last = at;
  }
  assert.equal((page.match(/<DisciplineReadiness /g) ?? []).length, 1, "readiness panel appears once");
  // One combined, request-cached revisions read for all drawings (not one API call per drawing).
  assert.match(page, /const drawingRevisionsByKey = cache\(/);
  assert.match(page, /projectDesignDrawingRevisionsMany\(handle, projectId,/);
  assert.doesNotMatch(page, /drawingRevisions\(handle, projectId, drawing\.id\)/);
  assert.match(page, /projectDesignComments\(handle, projectId, null, 100\)/);
  assert.match(page, /<a href="#readiness">\{copy\.jumpToBlocker\}<\/a>/);
  assert.doesNotMatch(page, /Batch Export|Upload New Revision/);
  assert.match(locales, /title: "Drawings and freeze readiness"/);
  assert.match(locales, /title: "المخططات وجاهزية التجميد"/);
  assert.match(locales, /a consultant's reply does not close a comment/);
  assert.match(locales, /ورد الاستشاري لا يغلق الملاحظة/);
});

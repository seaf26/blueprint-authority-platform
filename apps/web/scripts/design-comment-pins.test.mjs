import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { loadProjectDesignComments, raiseDesignComment } from "../src/server/auth/dashboard-data.mjs";
import { readDrawingRevisionPage } from "./drawing-revision-page-source.mjs";

// Owner, 10 Dec 2026: pins are reviewers' comments placed on the drawing. A reviewer marks a spot in the
// drawing viewer and writes the comment there; the pin shows as C1, C2, ... on the drawing and in the review list.

const projectId = "00000000-0000-4000-8000-000000000936";
const revisionId = "00000000-0000-4000-8000-000000000937";
const drawingId = "00000000-0000-4000-8000-000000000938";
const commentId = "00000000-0000-4000-8000-000000000939";
const authorId = "00000000-0000-4000-8000-000000000940";
const commandId = "00000000-0000-4000-8000-000000000941";
const spot = { x: 12.5, y: -3.25, z: 0 };

const session = {
  getSessionCredentials: async () => ({ access_token: "synthetic-access", access_token_expires_at: "2099-01-01T00:00:00Z" }),
  refreshTokens: async () => null,
  rotateSession: async () => false,
};

function raiseWith(returnedAnchor, sent) {
  return {
    ...session,
    requestRaise: async (_token, input) => {
      sent.push(input);
      return new Response(
        JSON.stringify({
          data: {
            comment: {
              id: commentId,
              projectId,
              drawingId,
              revisionId,
              classification: "minor",
              text: "Check the slab edge detail here.",
              anchor: returnedAnchor,
              state: "open",
              authorCustomerAccountId: authorId,
              recordVersion: 1,
              businessVersion: 1,
              recordedAt: "2026-12-10T08:30:00Z",
            },
          },
        }),
        { status: 201 },
      );
    },
  };
}

const pinnedInput = {
  projectId,
  revisionId,
  commandId,
  classification: "minor",
  text: "Check the slab edge detail here.",
  anchor: spot,
};

test("a pinned comment sends its spot and accepts only the same spot back", async () => {
  const sent = [];
  const raised = await raiseDesignComment("session", raiseWith(spot, sent), pinnedInput);
  assert.equal(raised.status, "raised");
  assert.deepEqual(raised.comment.anchor, spot);
  assert.deepEqual(sent[0].anchor, spot);

  const moved = await raiseDesignComment("session", raiseWith({ x: 99, y: -3.25, z: 0 }, []), pinnedInput);
  assert.equal(moved.status, "unavailable");
  const dropped = await raiseDesignComment("session", raiseWith(null, []), pinnedInput);
  assert.equal(dropped.status, "unavailable");

  const unpinned = await raiseDesignComment("session", raiseWith(undefined, []), { ...pinnedInput, anchor: undefined });
  assert.equal(unpinned.status, "raised");
  assert.equal(unpinned.comment.anchor, null);

  for (const bad of [{ x: 1, y: 2 }, { x: "left", y: 2, z: 0 }, { x: 1, y: 2, z: 0, w: 4 }, [1, 2, 3], { x: Number.NaN, y: 0, z: 0 }]) {
    const result = await raiseDesignComment("session", raiseWith(spot, []), { ...pinnedInput, anchor: bad });
    assert.equal(result.status, "invalid", JSON.stringify(bad));
  }
});

test("the comment list carries each comment's spot, and refuses a malformed one", async () => {
  const listed = (anchor) => ({
    ...session,
    requestComments: async () =>
      new Response(
        JSON.stringify({
          data: {
            projectId,
            comments: [
              {
                id: commentId,
                projectId,
                drawingId,
                drawingNumber: "S-101",
                discipline: "structural",
                revisionId,
                latestCorrectingRevisionId: null,
                classification: "minor",
                text: "Check the slab edge detail here.",
                ...(anchor === "absent" ? {} : { anchor }),
                state: "open",
                assignedReviewerCustomerAccountId: authorId,
                assignedEngineerCustomerAccountId: authorId,
                viewerSide: "reviewer",
                viewerActions: [],
                recordVersion: 1,
                businessVersion: 1,
                recordedAt: "2026-12-10T08:30:00Z",
              },
            ],
          },
          page: { itemCount: 1, nextCursor: null },
          meta: { correlation_id: commandId, data_as_of: "2026-12-10T08:31:00Z", source_version: 1 },
        }),
        { status: 200 },
      ),
  });
  const pinned = await loadProjectDesignComments("session", listed(spot), projectId);
  assert.equal(pinned.status, "ready");
  assert.deepEqual(pinned.comments[0].anchor, spot);
  // An API that does not send the spot yet: the comment simply has none.
  const older = await loadProjectDesignComments("session", listed("absent"), projectId);
  assert.equal(older.comments[0].anchor, null);
  const malformed = await loadProjectDesignComments("session", listed({ x: 1, y: 2 }), projectId);
  assert.equal(malformed.status, "unavailable");
});

test("the drawing page lets a reviewer mark a spot, write the comment, and find it again", async () => {
  const folder = new URL(
    "../src/app/(main)/dashboard/projects/[projectId]/design/drawings/[drawingId]/revisions/",
    import.meta.url,
  );
  const read = (file) => readFile(new URL(file, folder), "utf8");
  const [page, tools, form, viewer, pins, route, bff, copy, openapi] = await Promise.all([
    readDrawingRevisionPage(),
    read("revision-site-tools.tsx"),
    read("raise-comment-form.tsx"),
    read("drawing-viewer.tsx"),
    read("comment-pins.ts"),
    readFile(new URL("../src/app/api/design/projects/[projectId]/revisions/[revisionId]/comments/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/server/auth/bff.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/lib/i18n/drawing-workspace-copy.ts", import.meta.url), "utf8"),
    readFile(new URL("../../../contracts/openapi/phases/design.yaml", import.meta.url), "utf8"),
  ]);

  // Only someone who may raise a comment on this revision gets the button, and only once the viewer is open.
  assert.match(page, /canRaiseComment=\{revision\.canRaiseComment === true\}/);
  assert.match(tools, /viewerAvailable && canRaiseComment \?/);
  assert.match(tools, /viewerReady \? \(/);
  assert.match(tools, /placing=\{placing \|\| placingComment\}/);
  assert.match(tools, /setCommentSpot\(point\)/);
  assert.match(tools, /<RaiseDesignCommentForm[\s\S]*?anchor=\{commentSpot\}/);
  // One numbering for the list and the drawing, from the comments this person can already see.
  assert.match(page, /commentPinsFor\(/);
  assert.match(pins, /comment\.revisionId === revisionId && comment\.anchor/);
  assert.match(page, /pinLabels=\{new Map\(commentPins\.map/);
  assert.match(page, /<ShowOnDrawingButton commentId=\{comment\.id\}/);
  assert.match(page, /id=\{`design-comment-\$\{comment\.id\}`\}/);
  assert.match(viewer, /kind\?: "note" \| "comment"/);
  // The form sends the spot with the same retry-safe command, and refreshes so the pin appears.
  assert.match(form, /\.\.\.\(anchor \? \{ anchor \} : \{\}\)/);
  assert.match(form, /if \(pinned\) \{\s*router\.refresh\(\);/);
  assert.match(route, /\["command_id", "classification", "text", "anchor"\]/);
  assert.match(bff, /\.\.\.\(command\.anchor \? \{ anchor: command\.anchor \} : \{\}\)/);
  assert.match(openapi, /RaiseDesignCommentWire:[\s\S]*?anchor:[\s\S]*?DesignSiteNoteAnchor/);
  // English and Arabic.
  assert.match(copy, /commentOnDrawing: "Comment on drawing"/);
  assert.match(copy, /commentOnDrawing: "ملاحظة على اللوحة"/);
  assert.match(copy, /showOnDrawing: "Show on drawing"/);
  assert.match(copy, /showOnDrawing: "عرض على اللوحة"/);
});

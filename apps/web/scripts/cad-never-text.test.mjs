import assert from "node:assert/strict";
import test from "node:test";

import { readBoundedPrivateFilePreview } from "../src/lib/tenders/private-file-preview.mjs";

// Owner report 19 Dec 2026: a DXF drawing showed as lines of code. No page may show a drawing as text.
const dxf = "  0\nSECTION\n  2\nHEADER\n  9\n$ACADVER\n  1\nAC1027\n";
const response = (text) => new Response(text, { headers: { "content-length": String(text.length) } });

test("a DXF is never previewed as text: pages without the drawing viewer offer the download", async () => {
  assert.deepEqual(await readBoundedPrivateFilePreview(response(dxf)), { status: "unsupported" });
  assert.deepEqual(await readBoundedPrivateFilePreview(response(dxf), undefined, { spreadsheets: true }), {
    status: "unsupported",
  });
  assert.deepEqual(await readBoundedPrivateFilePreview(response(dxf), undefined, { spreadsheets: true, cad: true }), {
    status: "ready",
    format: "cad",
  });
  assert.equal((await readBoundedPrivateFilePreview(response("plain note"))).format, "text");
});

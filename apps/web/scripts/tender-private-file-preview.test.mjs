import assert from "node:assert/strict";
import test from "node:test";

import { PRIVATE_FILE_PREVIEW_MAX_BYTES, readBoundedPrivateFilePreview } from "../src/lib/tenders/private-file-preview.mjs";

test("private-file preview is capped at 20 MiB", () => {
  assert.equal(PRIVATE_FILE_PREVIEW_MAX_BYTES, 20 * 1024 * 1024);
});

test("declared oversize file is canceled before its body is consumed", async () => {
  let canceled = false;
  const response = new Response(
    new ReadableStream({ cancel() { canceled = true; } }),
    { headers: { "content-length": "11" } },
  );

  assert.deepEqual(await readBoundedPrivateFilePreview(response, 10), { status: "unsupported" });
  assert.equal(canceled, true);
});

test("bodyless responses are rejected without buffering an unbounded arrayBuffer", async () => {
  let arrayBufferCalled = false;
  const response = {
    headers: new Headers(),
    body: null,
    async arrayBuffer() {
      arrayBufferCalled = true;
      return new Uint8Array(11).buffer;
    },
  };

  assert.deepEqual(await readBoundedPrivateFilePreview(response, 10), { status: "unsupported" });
  assert.equal(arrayBufferCalled, false);
});

test("chunked file is canceled on the first chunk that exceeds the cap", async () => {
  let pulls = 0;
  let canceled = false;
  const response = new Response(
    new ReadableStream(
      {
        pull(controller) {
          pulls += 1;
          controller.enqueue(new Uint8Array(6));
        },
        cancel() { canceled = true; },
      },
      { highWaterMark: 0 },
    ),
  );

  assert.deepEqual(await readBoundedPrivateFilePreview(response, 10), { status: "unsupported" });
  assert.equal(pulls, 2);
  assert.equal(canceled, true);
});

test("PDF signatures and safe UTF-8 text can be previewed", async () => {
  const pdf = await readBoundedPrivateFilePreview(new Response("%PDF-1.7 synthetic"));
  const text = await readBoundedPrivateFilePreview(new Response("Synthetic CV evidence."));

  assert.equal(pdf.status, "ready");
  assert.equal(pdf.format, "pdf");
  assert.equal(text.status, "ready");
  assert.equal(text.format, "text");
  if (text.status === "ready" && text.format === "text") assert.equal(text.text, "Synthetic CV evidence.");
});

test("invalid UTF-8 and binary control content are unsupported", async () => {
  const invalidUtf8 = await readBoundedPrivateFilePreview(new Response(new Uint8Array([0xc3, 0x28])));
  const binary = await readBoundedPrivateFilePreview(new Response(new Uint8Array([0x41, 0x00, 0x42])));

  assert.deepEqual(invalidUtf8, { status: "unsupported" });
  assert.deepEqual(binary, { status: "unsupported" });
});

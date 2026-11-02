import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("RFI answer notification fragments resolve to their matching Contractor history item", async () => {
  const history = await readFile(
    new URL("../src/app/(main)/dashboard/site/site-rfi-history.tsx", import.meta.url),
    "utf8",
  );

  assert.match(history, /<details key=\{item\.id\} id=\{`site-rfi-\$\{item\.id\}`\}/);
});

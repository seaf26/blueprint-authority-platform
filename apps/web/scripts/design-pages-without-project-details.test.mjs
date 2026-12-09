import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

// Page check 2026-12-09: a design consultant can read design decisions, comments and (as project director) the
// team workload, but not the project's details record. These pages refused to open because of that record.
const root = new URL("../src/app/(main)/dashboard/projects/[projectId]/design/", import.meta.url);
const pages = ["review-times/page.tsx", "comments/print/page.tsx", "workload/page.tsx"];

for (const path of pages) {
  test(`${path} opens without the project's details record, using the default language and UTC`, async () => {
    const source = await readFile(new URL(path, root), "utf8");
    assert.doesNotMatch(source, /if \(project\.status !== "ready"\) return <Unavailable/);
    assert.match(
      source,
      /if \(project\.status === "ready"\) locale = project\.project\.settings\.uiLocale \?\? locale;/,
    );
    assert.match(source, /project\.status === "ready" \? \(project\.project\.settings\.timezone \?\? "UTC"\) : "UTC"/);
  });
}

test("printed pages fall back to the name in the person's project list", async () => {
  for (const path of ["review-times/page.tsx", "comments/print/page.tsx"]) {
    const source = await readFile(new URL(path, root), "utf8");
    assert.match(source, /await permittedProjectLabel\(handle, projectId\)\) \?\? projectId\.slice\(0, 8\)/);
    assert.match(source, /projectLabel=\{projectLabel\}/);
  }
});

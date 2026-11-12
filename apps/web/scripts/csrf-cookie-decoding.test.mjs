import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../src/app/(main)/dashboard/", import.meta.url);
const guardedHelpers = [
  "site/site-system-outage-form.tsx",
  "site/site-command-center.tsx",
  "tenders/[tenderId]/status/deadline-extension-form.tsx",
  "tenders/[tenderId]/addenda/tender-addendum-actions.tsx",
  "tenders/[tenderId]/documents/tender-document-actions.tsx",
  "tenders/[tenderId]/documents/tender-clarification-answer.tsx",
  "tenders/[tenderId]/documents/tender-committee-clarification-inbox.tsx",
  "tenders/[tenderId]/evaluation/configure/configure-evaluation.tsx",
];

test("malformed dashboard CSRF cookie encoding returns the existing unavailable-token path", async () => {
  for (const path of guardedHelpers) {
    const source = await readFile(new URL(path, root), "utf8");
    assert.match(
      source,
      /try\s*\{\s*return decodeURIComponent\([\s\S]{0,140}?\);\s*\}\s*catch\s*\{\s*return null;/,
      `${path} must catch malformed cookie encoding`,
    );
  }

  const coordination = await readFile(new URL("site/inspection-coordination-workspace.tsx", root), "utf8");
  assert.match(coordination, /try\s*\{\s*csrf = encodedCsrf \? decodeURIComponent\(encodedCsrf\) : "";\s*\}\s*catch\s*\{\s*csrf = "";/);
});

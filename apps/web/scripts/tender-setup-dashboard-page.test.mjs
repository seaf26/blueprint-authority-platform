import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const page = new URL("../src/app/(main)/dashboard/tenders/setup/page.tsx", import.meta.url);
const workspace = new URL("../src/app/(main)/dashboard/tenders/setup/tender-setup-workspace.tsx", import.meta.url);
const navigation = new URL("../src/navigation/sidebar/sidebar-items.ts", import.meta.url);

test("Tender setup page uses the live protected API and shows denied state without sample fallback", async () => {
  const pageSource = await readFile(page, "utf8");
  const componentSource = await readFile(workspace, "utf8");
  assert.match(pageSource, /tenderSetupWorkFields\(handle\)/);
  assert.match(pageSource, /result\.status === "denied"/);
  assert.match(componentSource, /\/api\/tender-setup\/work-fields/);
  assert.match(componentSource, /\/api\/tender-setup\/projects/);
  assert.match(componentSource, /requestHasTrustedOrigin|fetch\(/);
  assert.doesNotMatch(componentSource, /fixtures?|mockData|sample data/i);
});

test("Tender setup navigation stays under Tender workspace and uses the shared dashboard", async () => {
  const source = await readFile(navigation, "utf8");
  assert.match(source, /id: "tender-setup"[\s\S]*?title: "Tender setup"[\s\S]*?url: "\/dashboard\/tenders\/setup"/);
});

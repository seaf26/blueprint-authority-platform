import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../src/", import.meta.url);
const source = (path) => readFile(new URL(path, root), "utf8");
const payments = "app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/";

test("workspace lists share one accessible empty-state box", async () => {
  const component = await source("components/empty-state.tsx");
  assert.match(component, /from "@\/components\/ui\/empty"/);
  assert.match(component, /role="status"/);
  assert.match(component, /aria-hidden="true"/);

  const users = [
    "app/(main)/dashboard/default/page.tsx",
    `${payments}contractor-ipc-claims.tsx`,
    `${payments}contractor-ipc-claim-history.tsx`,
    `${payments}contractor-ipc-quantity-disputes.tsx`,
    `${payments}owner-ipc-dispute-history.tsx`,
    `${payments}completion-defects-history.tsx`,
  ];
  for (const path of users) {
    const page = await source(path);
    assert.match(page, /<EmptyState [^>]*title=\{copy\.(empty|noProjects)\}/, path);
  }
});

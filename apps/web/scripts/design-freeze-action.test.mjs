import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  commandForUnfreezeIntent,
  isTerminalUnfreezeResponse,
  unfreezeIntent,
} from "../src/lib/design-unfreeze-retry.mjs";

const componentPath = new URL(
  "../src/app/(main)/dashboard/projects/[projectId]/design/discipline-readiness.tsx",
  import.meta.url,
);
const unfreezeRoutePath = new URL(
  "../src/app/api/design/projects/[projectId]/disciplines/[discipline]/unfreeze/route.ts",
  import.meta.url,
);

test("discipline freeze and reasoned unfreeze send the double-submit CSRF token required by their BFF routes", async () => {
  const source = await readFile(componentPath, "utf8");
  const routeSource = await readFile(unfreezeRoutePath, "utf8");

  assert.match(source, /function csrfToken\(\)/);
  assert.match(source, /"X-CSRF-Token": csrf/);
  assert.match(source, /Why must \$\{LABELS\[discipline\]\} be reopened/);
  assert.match(source, /\/unfreeze/);
  assert.match(source, /reason: reason\.trim\(\)/);
  assert.match(source, /command_id: command\.commandId/);
  assert.match(routeSource, /key !== "command_id"/);
  assert.match(routeSource, /commandId: input\.command_id/);
});

test("a confirmed freeze refreshes the server-owned five-discipline readiness projection", async () => {
  const source = await readFile(componentPath, "utf8");

  assert.match(
    source,
    /response\.status === 201 && body\?\.status === "frozen"[\s\S]{0,140}router\.refresh\(\)/,
  );
  assert.match(source, /freezeAllowedDisciplines\.includes\(item\.discipline\)/);
});

test("unfreeze retries retain their command ID only through ambiguous outcomes", () => {
  const intent = unfreezeIntent({
    projectId: "00000000-0000-0000-0000-000000000001",
    discipline: "architectural",
    recordId: "00000000-0000-0000-0000-000000000010",
    businessVersion: 2,
    concurrencyVersion: 2,
    reason: "Reopen after the coordination review.",
  });
  const first = commandForUnfreezeIntent(null, intent, () => "00000000-0000-4000-8000-000000000100");
  const retry = commandForUnfreezeIntent(first, intent, () => "00000000-0000-4000-8000-000000000101");
  const nextIntent = commandForUnfreezeIntent(first, `${intent}-new`, () => "00000000-0000-4000-8000-000000000101");

  assert.equal(retry.commandId, first.commandId);
  assert.equal(nextIntent.commandId, "00000000-0000-4000-8000-000000000101");
  assert.equal(isTerminalUnfreezeResponse(502), false);
  assert.equal(isTerminalUnfreezeResponse(409), true);
});

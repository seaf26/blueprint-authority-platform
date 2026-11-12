import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const pagePath = new URL("../src/app/(main)/dashboard/projects/[projectId]/design/page.tsx", import.meta.url);

test("Design register dependency activity uses permitted project locale and timezone", async () => {
  const source = await readFile(pagePath, "utf8");

  assert.match(source, /permittedProjectDetails\(handle, projectId\)/);
  assert.match(source, /project\.project\.settings\.uiLocale/);
  assert.match(source, /project\.project\.settings\.timezone/);
  assert.match(source, /DesignDependencyPanel locale=\{locale\} timeZone=\{timeZone\}/);
  assert.match(source, /formatDateTime\(dependency\.recordedAt\)/);
  assert.match(source, /timeZone: "UTC"/);
  assert.match(source, /<time dateTime=\{dependency\.recordedAt\}>/);
});

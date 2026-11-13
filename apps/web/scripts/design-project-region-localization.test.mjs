import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const pagePath = new URL("../src/app/(main)/dashboard/projects/[projectId]/design/page.tsx", import.meta.url);
const closurePath = new URL("../src/app/(main)/dashboard/projects/[projectId]/design/dependency-close-form.tsx", import.meta.url);

test("Design register dependency activity uses permitted project locale and timezone", async () => {
  const source = await readFile(pagePath, "utf8");

  assert.match(source, /permittedProjectDetails\(handle, projectId\)/);
  assert.match(source, /project\.project\.settings\.uiLocale/);
  assert.match(source, /project\.project\.settings\.timezone/);
  assert.match(source, /DesignDependencyPanel projectId=\{projectId\} locale=\{locale\} timeZone=\{timeZone\}/);
  assert.match(source, /formatDateTime\(dependency\.recordedAt\)/);
  assert.match(source, /dependency\.status === "closed"/);
  assert.match(source, /dependency\.canClose/);
  assert.match(source, /timeZone: "UTC"/);
  assert.match(source, /<time dateTime=\{dependency\.recordedAt\}>/);

  const closure = await readFile(closurePath, "utf8");
  assert.match(closure, /useUnsavedDashboardNavigation/);
  assert.match(closure, /dependencies\/\$\{encodeURIComponent\(dependencyId\)\}\/close/);
  assert.match(closure, /body: JSON\.stringify\(\{ command_id: command, expected_record_version: recordVersion, resolution: trimmed \}\)/);
  assert.match(closure, /lang=\{locale\} dir=\{locale === "ar" \? "rtl" : "ltr"\}/);
});

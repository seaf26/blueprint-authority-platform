import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const formPath = new URL("../src/app/(main)/dashboard/projects/[projectId]/design/drawing-registration-form.tsx", import.meta.url);
const routePath = new URL("../src/app/api/design/projects/[projectId]/drawings/route.ts", import.meta.url);
const pagePath = new URL("../src/app/(main)/dashboard/projects/[projectId]/design/page.tsx", import.meta.url);
const bffPath = new URL("../src/server/auth/bff.ts", import.meta.url);
const dataPath = new URL("../src/server/auth/dashboard-data.mjs", import.meta.url);
const localePath = new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url);
const openApiPath = new URL("../../../contracts/openapi/phases/design.yaml", import.meta.url);

test("Design drawing registration follows the approved contract and current session boundary", async () => {
  const [form, route, page, bff, data, locale, openApi] = await Promise.all([
    readFile(formPath, "utf8"),
    readFile(routePath, "utf8"),
    readFile(pagePath, "utf8"),
    readFile(bffPath, "utf8"),
    readFile(dataPath, "utf8"),
    readFile(localePath, "utf8"),
    readFile(openApiPath, "utf8"),
  ]);

  assert.match(page, /<DrawingRegistrationForm projectId=\{projectId\} locale=\{locale\} copy=\{copy\.drawingRegistration\}/);
  assert.match(form, /name="discipline"/);
  for (const key of ["drawing_number", "title", "drawing_type", "scale"]) assert.match(form, new RegExp(`name="${key}"`));
  assert.match(form, /let currentCommandId = commandId\.current/);
  assert.match(form, /if \(!currentCommandId\) \{\s*currentCommandId = crypto\.randomUUID\(\);\s*commandId\.current = currentCommandId;\s*\}/);
  assert.match(form, /command_id: currentCommandId/);
  assert.match(form, /if \(result\?\.status !== "unavailable"\) commandId\.current = null/);
  assert.match(form, /"X-CSRF-Token": csrf/);
  assert.match(form, /router\.refresh\(\)/);
  assert.match(route, /requestHasTrustedOrigin\(request\).*requestHasValidCsrf\(request\)/s);
  assert.match(route, /allowedKeys = new Set\(\["command_id", "discipline", "drawing_number", "title", "drawing_type", "scale", "sheet_size", "projection", "cad_reference"\]\)/);
  assert.match(route, /registerProjectDesignDrawing\(handle/);
  assert.match(bff, /Authorization: `Bearer \$\{accessToken\}`/);
  assert.match(bff, /command_id: drawing\.commandId/);
  assert.match(data, /DRAWING_NUMBER_ALREADY_EXISTS/);
  assert.match(data, /DISCIPLINE_FROZEN/);
  assert.match(data, /item\.status !== "draft"/);
  assert.match(openApi, /RegisterDesignDrawingWire:/);
  assert.match(openApi, /drawing_number:/);
  assert.match(openApi, /drawing_type:/);
  assert.match(locale, /تسجيل رسم/);
  assert.match(locale, /Register a drawing/);
  assert.match(form, /dir=\{locale === "ar" \? "rtl" : "ltr"\}/);
  assert.match(form, /useUnsavedDashboardNavigation\(copy\.leaveUnsavedConfirm\)/);
  assert.match(form, /markDirty\(dirtyKey\)/);
  assert.match(form, /clearDirty\(dirtyKey\)/);
  assert.match(form, /copy\.unsavedChanges/);
  assert.match(locale, /unsavedChanges: "This drawing registration has unsaved changes\."/);
  assert.match(locale, /unsavedChanges: "توجد تغييرات غير محفوظة في تسجيل الرسم\."/);
});

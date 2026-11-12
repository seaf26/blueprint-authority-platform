import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const formPath = new URL("../src/app/(main)/dashboard/projects/[projectId]/design/drawings/[drawingId]/revisions/revision-reservation-form.tsx", import.meta.url);
const routePath = new URL("../src/app/api/design/projects/[projectId]/drawings/[drawingId]/revisions/route.ts", import.meta.url);
const pagePath = new URL("../src/app/(main)/dashboard/projects/[projectId]/design/drawings/[drawingId]/revisions/page.tsx", import.meta.url);
const bffPath = new URL("../src/server/auth/bff.ts", import.meta.url);
const dataPath = new URL("../src/server/auth/dashboard-data.mjs", import.meta.url);
const localePath = new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url);
const openApiPath = new URL("../../../contracts/openapi/phases/design.yaml", import.meta.url);

test("Design revision reservation follows the API contract and refreshes the existing workflow", async () => {
  const [form, route, page, bff, data, locale, openApi] = await Promise.all([
    readFile(formPath, "utf8"),
    readFile(routePath, "utf8"),
    readFile(pagePath, "utf8"),
    readFile(bffPath, "utf8"),
    readFile(dataPath, "utf8"),
    readFile(localePath, "utf8"),
    readFile(openApiPath, "utf8"),
  ]);

  assert.match(page, /<RevisionReservationForm projectId=\{result\.projectId\} drawingId=\{result\.drawingId\}/);
  assert.match(form, /name="revision_code"/);
  assert.match(form, /maxLength=\{64\}/);
  assert.match(form, /"X-CSRF-Token": csrf/);
  assert.match(form, /let currentCommandId = commandId\.current/);
  assert.match(form, /if \(!currentCommandId\) \{\s*currentCommandId = crypto\.randomUUID\(\);\s*commandId\.current = currentCommandId;\s*\}/);
  assert.match(form, /command_id: currentCommandId/);
  assert.match(form, /if \(result\?\.status !== "unavailable"\) commandId\.current = null/);
  assert.match(form, /router\.refresh\(\)/);
  assert.match(route, /requestHasTrustedOrigin\(request\).*requestHasValidCsrf\(request\)/s);
  assert.match(route, /key !== "command_id" && key !== "revision_code"/);
  assert.match(route, /reserveProjectDesignRevision\(handle/);
  assert.match(bff, /revision_code: reservation\.revisionCode\.trim\(\)/);
  assert.match(data, /REVISION_CODE_ALREADY_EXISTS/);
  assert.match(data, /DISCIPLINE_FROZEN/);
  assert.match(data, /item\.status !== "awaiting_evidence"/);
  assert.match(openApi, /ReserveDesignDrawingRevisionWire:/);
  assert.match(openApi, /revision_code: \{ type: string, minLength: 1, maxLength: 64/);
  assert.match(locale, /حجز مراجعة/);
  assert.match(locale, /Reserve a revision/);
  assert.match(form, /dir=\{locale === "ar" \? "rtl" : "ltr"\}/);
  assert.match(form, /useUnsavedDashboardNavigation\(copy\.leaveUnsavedConfirm\)/);
  assert.match(form, /markDirty\(dirtyKey\)/);
  assert.match(form, /clearDirty\(dirtyKey\)/);
  assert.match(form, /copy\.unsavedChanges/);
  assert.match(locale, /unsavedChanges: "This revision reservation has unsaved changes\."/);
  assert.match(locale, /unsavedChanges: "توجد تغييرات غير محفوظة في حجز المراجعة\."/);
});

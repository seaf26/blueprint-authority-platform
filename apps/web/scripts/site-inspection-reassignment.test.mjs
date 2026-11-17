import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const route = new URL("../src/app/api/contracts/[contractId]/site-inspections/[inspectionId]/reassign/route.ts", import.meta.url);
const component = new URL("../src/app/(main)/dashboard/site/site-inspection-queue.tsx", import.meta.url);
const locale = new URL("../src/lib/dashboard-locale.ts", import.meta.url);
const data = new URL("../src/server/auth/dashboard-data.mjs", import.meta.url);
const responseWindow = new URL("../../api/app/Modules/Site/Services/SiteInspectionResponseWindow.php", import.meta.url);
const reassignService = new URL("../../api/app/Modules/Site/Services/ReassignSiteInspection.php", import.meta.url);
const siteOpenApi = new URL("../../../contracts/openapi/phases/site.yaml", import.meta.url);

test("inspection reassignment BFF requires trusted origin, CSRF, exact IDs, version and session", async () => {
  const source = await readFile(route, "utf8");
  assert.match(source, /requestHasTrustedOrigin\(request\)\s*\|\|\s*!requestHasValidCsrf\(request\)/);
  assert.match(source, /SESSION_COOKIE/);
  assert.match(source, /targetAccountId/);
  assert.match(source, /recordVersion/);
  assert.match(source, /Object\.keys\(body\)\.length !== 3/);
  assert.match(source, /conflict: 409/);
});

test("inspection queue exposes the reassignment action only for claimed items with eligible targets", async () => {
  const source = await readFile(component, "utf8");
  const projection = await readFile(data, "utf8");
  assert.match(source, /item\.state === "open"/);
  assert.match(source, /item\.assignable_accounts\.length/);
  assert.match(source, /item\.record_version/);
  assert.match(source, /<option value="" disabled>/);
  assert.doesNotMatch(source, /next\[item\.id\] = item\.assignable_accounts\[0\]\.id/);
  assert.match(source, /lang=\{locale\} dir=\{locale === "ar" \? "rtl" : "ltr"\}/);
  assert.match(source, /current_assignee/);
  assert.match(source, /response_window_started_at/);
  assert.match(source, /response_window_ends_at/);
  assert.match(projection, /validResponseWindow/);
  assert.match(projection, /hasClockFields/);
  assert.match(projection, /4 \* 60 \* 60 \* 1000/);
  assert.match(projection, /Date\.parse\(responseWindowStart\) >= Date\.parse\(item\.adjusted_due_at\)/);
});

test("inspection reassignment feedback is localized in English and Arabic", async () => {
  const componentSource = await readFile(component, "utf8");
  const source = await readFile(locale, "utf8");
  assert.match(componentSource, /response\.status === 404 \|\| response\.status === 409\) setClaimMessage\(copy\.reassignUnavailable\)/);
  assert.match(source, /reassignSucceeded: "Inspection reassigned/);
  assert.match(source, /reassignSucceeded: "أُعيد إسناد الفحص/);
  assert.match(source, /reassignUnavailable/);
  assert.match(source, /response window may have expired/);
  assert.match(source, /نافذة الاستجابة قد انتهت/);
  assert.match(source, /responseWindow: "Four-hour Consultant review window"/);
  assert.match(source, /responseWindow: "نافذة مراجعة الاستشاري ذات الأربع ساعات"/);
});

test("expired and breached response windows fail closed without allowing a replacement action", async () => {
  const source = await readFile(reassignService, "utf8");
  const openApi = await readFile(siteOpenApi, "utf8");
  assert.match(source, /\$responseWindow\['breached'\] \|\| now\(\)->greaterThan\(\$responseWindow\['endsAt'\]\)/);
  assert.match(source, /\$target->id === \$actor->id/);
  assert.match(openApi, /INSPECTION_RESPONSE_WINDOW_EXPIRED/);
  assert.match(openApi, /INSPECTION_RESPONSE_WINDOW_UNAVAILABLE/);
  assert.match(openApi, /ASSIGNEE_NOT_AVAILABLE/);
  assert.match(openApi, /exact response-window boundary remains eligible/);
});

test("reassignment queue regression asserts the replacement response-window projection", async () => {
  const source = await readFile(new URL("../../api/tests/Feature/Contracts/ExecutionAppointmentLookupTest.php", import.meta.url), "utf8");
  const openApi = await readFile(siteOpenApi, "utf8");
  assert.match(source, /response_window_started_at', '2026-10-27T13:00:00\.000000Z/);
  assert.match(source, /findOrFail\('95000000-0000-0000-0000-000000000001'\)->replicate\(\)/);
  assert.match(source, /response_window_ends_at', '2026-10-27T17:00:00\.000000Z/);
  assert.match(source, /response_window_started_at', '2026-10-27T10:30:00\.000000Z/);
  assert.match(source, /response_window_ends_at', '2026-10-27T14:30:00\.000000Z/);
  const projection = await readFile(responseWindow, "utf8");
  assert.match(projection, /site_consultant_sla_breaches/);
  assert.match(projection, /escalation_due_at/);
  assert.match(openApi, /inspection_window_start_date: \{ type: \[string, 'null'\], format: date \}/);
  assert.match(openApi, /response_window_ends_at: \{ type: \[string, 'null'\], format: date-time/);
});

test("session-bound command validates target identity and expected record version", async () => {
  const source = await readFile(data, "utf8");
  assert.match(source, /export async function reassignSiteInspection/);
  assert.match(source, /UUID_PATTERN\.test\(input\.targetAccountId/);
  assert.match(source, /Number\.isSafeInteger\(input\.recordVersion\)/);
});

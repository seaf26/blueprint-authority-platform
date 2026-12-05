import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { isValidProjectTimeZone, projectDateTimeInputToIso, projectDateTimeIsoToInput } from "../src/lib/i18n/project-date-time.mjs";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("project local times convert to and from instants using the configured IANA zone", () => {
  assert.equal(projectDateTimeInputToIso("2026-06-01T10:30", "Asia/Riyadh"), "2026-06-01T07:30:00.000Z");
  assert.equal(projectDateTimeInputToIso("2026-01-01T10:30", "Europe/London"), "2026-01-01T10:30:00.000Z");
  assert.equal(projectDateTimeInputToIso("2026-06-01T10:30", "Europe/London"), "2026-06-01T09:30:00.000Z");
  assert.equal(projectDateTimeIsoToInput("2026-06-01T07:30:00.000Z", "Asia/Riyadh"), "2026-06-01T10:30");
});

test("project local time conversion rejects invalid, nonexistent, and ambiguous values", () => {
  assert.equal(projectDateTimeInputToIso("2026-02-30T10:30", "Asia/Riyadh"), null);
  assert.equal(projectDateTimeInputToIso("2026-06-01T10:30", "Not/AZone"), null);
  assert.equal(projectDateTimeInputToIso("2026-03-29T01:30", "Europe/London"), null);
  assert.equal(projectDateTimeInputToIso("2026-10-25T01:30", "Europe/London"), null);
  assert.equal(projectDateTimeIsoToInput("invalid", "Europe/London"), "");
});

test("project regional settings accept a valid zone or cleared value and block invalid zones before save", async () => {
  assert.equal(isValidProjectTimeZone("Asia/Riyadh"), true);
  assert.equal(isValidProjectTimeZone(""), true);
  assert.equal(isValidProjectTimeZone("Not/AZone"), false);
  const [control, dictionary] = await Promise.all([
    read("../src/app/(main)/dashboard/projects/[projectId]/project-regional-settings-control.tsx"),
    read("../src/lib/i18n/dashboard-locale.ts"),
  ]);
  assert.match(control, /isValidProjectTimeZone\(normalizedTimezone\)/);
  assert.match(control, /disabled=\{saving \|\| !timezoneValid/);
  assert.match(control, /regionalTimezoneInvalid: string/);
  assert.match(dictionary, /regionalTimezoneInvalid: "Enter a timezone like Africa\/Cairo/);
  assert.match(dictionary, /regionalTimezoneInvalid: "أدخل منطقة زمنية مثل Africa\/Cairo/);
});

test("Site and Tender date-time forms use scoped project time zones and localized guidance", async () => {
  const [siteNcr, gradeD, publication, opening, extension, technical, sitePage, gradeDPage, publicationPage, openingPage, statusPage, locale, note] = await Promise.all([
    read("../src/app/(main)/dashboard/site/site-ncr-workflow.tsx"),
    read("../src/app/(main)/dashboard/site/inspections/[inspectionId]/site-grade-d-ncr-response-form.tsx"),
    read("../src/app/(main)/dashboard/projects/[projectId]/tenders/new/tender-publication-form.tsx"),
    read("../src/app/(main)/dashboard/tenders/[tenderId]/opening/tender-opening-configuration.tsx"),
    read("../src/app/(main)/dashboard/tenders/[tenderId]/status/deadline-extension-form.tsx"),
    read("../src/app/(main)/dashboard/tenders/[tenderId]/evaluation/technical/technical-review-workspace.tsx"),
    read("../src/app/(main)/dashboard/site/page.tsx"),
    read("../src/app/(main)/dashboard/site/inspections/[inspectionId]/page.tsx"),
    read("../src/app/(main)/dashboard/projects/[projectId]/tenders/new/page.tsx"),
    read("../src/app/(main)/dashboard/tenders/[tenderId]/opening/page.tsx"),
    read("../src/app/(main)/dashboard/tenders/[tenderId]/status/page.tsx"),
    read("../src/lib/i18n/dashboard-locale.ts"),
    read("../src/lib/i18n/project-time-zone-note.tsx"),
  ]);

  for (const source of [siteNcr, gradeD, publication, opening, extension, technical]) {
    assert.match(source, /projectDateTimeInputToIso\(/);
    assert.match(source, /ProjectTimeZoneNote/);
  }
  const regionalSettingsControl = await read("../src/app/(main)/dashboard/projects/[projectId]/project-regional-settings-control.tsx");
  assert.match(regionalSettingsControl, /isValidProjectTimeZone\(normalizedTimezone\)/);
  assert.match(regionalSettingsControl, /aria-invalid=\{!timezoneValid\}/);
  assert.match(regionalSettingsControl, /aria-describedby=\{!timezoneValid \? "project-timezone-error" : undefined\}/);
  assert.match(regionalSettingsControl, /disabled=\{saving \|\| !timezoneValid/);
  assert.match(opening, /projectDateTimeIsoToInput\(initialOpeningAt, timeZone\)/);
  assert.match(gradeD, /projectDateTimeIsoToInput\(serverTime \?\? new Date\(\)\.toISOString\(\), timeZone\)/);
  assert.match(sitePage, /<SiteNcrWorkflow locale=\{locale\} timeZone=\{timeZone\}/);
  assert.match(gradeDPage, /timeZone=\{timeZone\}/);
  assert.match(publicationPage, /timeZone=\{project\.project\.settings\.timezone \?\? "UTC"\}/);
  assert.match(openingPage, /timeZone=\{projectTimeZone\}/);
  assert.match(statusPage, /timeZone=\{timeZone\}/);
  assert.match(locale, /projectTimeZoneInput: "Times use the project time zone: \{timeZone\}\."/);
  assert.match(locale, /projectTimeZoneInput: "تُفسَّر الأوقات حسب المنطقة الزمنية للمشروع: \{timeZone\}\."/);
  assert.match(locale, /regionalTimezoneInvalid: "Enter a timezone like Africa\/Cairo/);
  assert.match(locale, /regionalTimezoneInvalid: "أدخل منطقة زمنية مثل Africa\/Cairo/);
  assert.match(note, /<bdi dir="ltr">\{timeZone\}<\/bdi>/);
});

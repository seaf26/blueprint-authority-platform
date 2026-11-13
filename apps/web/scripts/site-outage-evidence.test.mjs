import * as dashboardData from "../src/server/auth/dashboard-data.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { projectDateTimeInputToIso } from "../src/lib/i18n/project-date-time.mjs";

const contractId = "00000000-0000-4000-8000-000000000601";
const outageId = "00000000-0000-4000-8000-000000000602";
const uploadCommandId = "00000000-0000-4000-8000-000000000603";
const verifyCommandId = "00000000-0000-4000-8000-000000000604";
const fileVersionId = "00000000-0000-4000-8000-000000000605";
const session = {
  access_token: "server-access-token",
  refresh_token: "server-refresh-token",
  access_token_expires_at: "2030-01-01T00:00:00.000Z",
};

test("project wall-clock values resolve independently of the viewer timezone", () => {
  assert.equal(projectDateTimeInputToIso("2026-06-01T10:30", "Asia/Riyadh"), "2026-06-01T07:30:00.000Z");
  assert.equal(projectDateTimeInputToIso("2026-01-01T10:30", "Europe/London"), "2026-01-01T10:30:00.000Z");
  assert.equal(projectDateTimeInputToIso("2026-06-01T10:30", "Europe/London"), "2026-06-01T09:30:00.000Z");
});

test("project wall-clock conversion rejects invalid, missing, DST-gap and DST-overlap times", () => {
  assert.equal(projectDateTimeInputToIso("2026-02-30T10:30", "Asia/Riyadh"), null);
  assert.equal(projectDateTimeInputToIso("2026-06-01T10:30", "Not/AZone"), null);
  assert.equal(projectDateTimeInputToIso("2026-03-29T01:30", "Europe/London"), null);
  assert.equal(projectDateTimeInputToIso("2026-10-25T01:30", "Europe/London"), null);
});

const sessionDependencies = (additional) => ({
  now: () => Date.parse("2026-11-05T10:00:00.000Z"),
  getSessionCredentials: async () => session,
  refreshTokens: async () => null,
  rotateSession: async () => false,
  ...additional,
});

test("uploads Owner outage evidence through the current session and returns only its FileVersion ID", async () => {
  assert.equal(typeof dashboardData.uploadSiteSystemOutageEvidence, "function");
  let requested;
  const result = await dashboardData.uploadSiteSystemOutageEvidence(
    "opaque-session",
    sessionDependencies({
      requestSiteSystemOutageEvidence: async (token, input) => {
        requested = { token, input };
        return new Response(JSON.stringify({ data: { file_version_id: fileVersionId } }), { status: 201 });
      },
    }),
    {
      contractId,
      outageId,
      commandId: uploadCommandId,
      file: new File(["synthetic outage evidence"], "outage.pdf", { type: "application/pdf" }),
    },
  );

  assert.deepEqual(result, { status: "uploaded", fileVersionId });
  assert.equal(requested.token, "server-access-token");
  assert.equal(requested.input.outageId, outageId);
  assert.equal(requested.input.file.name, "outage.pdf");
});

test("verifies only a well-formed outage interval and exact uploaded FileVersion", async () => {
  assert.equal(typeof dashboardData.verifySiteSystemOutage, "function");
  let requested;
  const input = {
    contractId,
    outageId,
    commandId: verifyCommandId,
    startAt: "2026-11-05T08:00:00.000Z",
    endAt: "2026-11-05T08:30:00.000Z",
    evidenceFileVersionId: fileVersionId,
  };
  const result = await dashboardData.verifySiteSystemOutage(
    "opaque-session",
    sessionDependencies({
      requestSiteSystemOutageVerification: async (token, value) => {
        requested = { token, value };
        return new Response(
          JSON.stringify({
            data: { record_ref: { recordType: "system-outage", recordId: outageId, businessVersion: 1 } },
          }),
          { status: 201 },
        );
      },
    }),
    input,
  );

  assert.deepEqual(result, { status: "verified" });
  assert.equal(requested.token, "server-access-token");
  assert.deepEqual(requested.value, input);
});

test("rejects malformed outage scope before making an authenticated request", async () => {
  assert.equal(typeof dashboardData.uploadSiteSystemOutageEvidence, "function");
  let requests = 0;
  const result = await dashboardData.uploadSiteSystemOutageEvidence(
    "opaque-session",
    sessionDependencies({
      requestSiteSystemOutageEvidence: async () => {
        requests += 1;
        return new Response("{}", { status: 500 });
      },
    }),
    {
      contractId,
      outageId: "untrusted-id",
      commandId: uploadCommandId,
      file: new File(["synthetic"], "outage.pdf", { type: "application/pdf" }),
    },
  );

  assert.deepEqual(result, { status: "invalid" });
  assert.equal(requests, 0);
});

test("outage BFF routes require trusted origin, CSRF, exact input, and private responses", async () => {
  const uploadRoute = await readFile(
    new URL("../src/app/api/contracts/[contractId]/site/outages/[outageId]/evidence/route.ts", import.meta.url),
    "utf8",
  );
  const verifyRoute = await readFile(
    new URL("../src/app/api/contracts/[contractId]/site/outages/[outageId]/verify/route.ts", import.meta.url),
    "utf8",
  );
  for (const source of [uploadRoute, verifyRoute]) {
    assert.match(source, /requestHasTrustedOrigin\(request\)\s*\|\|\s*!requestHasValidCsrf\(request\)/);
    assert.match(source, /SESSION_COOKIE/);
    assert.match(source, /Cache-Control.*private, no-store/);
    assert.doesNotMatch(source, /companyId|roleId|actorId|storageKey|objectVersionId|checksum/);
  }
  assert.match(uploadRoute, /entries\.length !== 1/);
  assert.match(uploadRoute, /file\.size > 20 \* 1024 \* 1024/);
  assert.match(verifyRoute, /endAt,evidenceFileVersionId,startAt/);
  assert.match(verifyRoute, /verifySiteSystemOutage\(handle/);
});

test("Site command center exposes the bilingual Owner outage workflow in its Contract context", async () => {
  const center = await readFile(
    new URL("../src/app/(main)/dashboard/site/site-command-center.tsx", import.meta.url),
    "utf8",
  );
  const form = await readFile(
    new URL("../src/app/(main)/dashboard/site/site-system-outage-form.tsx", import.meta.url),
    "utf8",
  );
  const locale = await readFile(new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url), "utf8");
  assert.match(center, /<SiteSystemOutageForm contractId=\{contractId\} locale=\{locale\}/);
  assert.match(form, /dir="ltr"/);
  assert.match(form, /copy\.startAt/);
  assert.match(form, /copy\.endAt/);
  assert.match(form, /useUnsavedDashboardNavigation\(copy\.leaveUnsavedConfirm\)/);
  assert.match(form, /clearDirty\(draftKey\)/);
  assert.match(form, /copy\.unsavedChanges/);
  assert.match(form, /window\.confirm\(copy\.leaveUnsavedConfirm\)/);
  assert.match(form, /if \(!complete && hasUnsavedChanges && !window\.confirm\(copy\.leaveUnsavedConfirm\)\) return;[\s\S]*?clearDirty\(draftKey\);[\s\S]*?setPending\(null\);/);
  assert.match(form, /key=\{fileInputVersion\}/);
  assert.match(form, /copy\.evidenceFile/);
  assert.match(form, /const uploadAttemptLocked = Boolean\(pending && !pending\.fileVersionId\)/);
  assert.match(form, /const intervalLocked = uploadAttemptLocked \|\| Boolean\(pending\?\.fileVersionId && !canAdjustInterval\)/);
  assert.match(form, /disabled=\{busy \|\| complete \|\| intervalLocked\}/);
  assert.match(form, /disabled=\{busy \|\| complete \|\| uploadAttemptLocked \|\| Boolean\(pending\?\.fileVersionId\)\}/);
  assert.match(form, /<Button type="submit" disabled=\{busy \|\| complete\}>/);
  assert.match(form, /projectDateTimeInputToIso\(startValue, timeZone\)/);
  assert.match(form, /projectDateTimeInputToIso\(endValue, timeZone\)/);
  assert.match(form, /<ProjectTimeZoneNote locale=\{locale\} timeZone=\{timeZone\}/);
  assert.doesNotMatch(form, /Date\.parse\(startValue\)|Date\.parse\(endValue\)/);
  assert.match(center, /<SiteSystemOutageForm contractId=\{contractId\} locale=\{locale\} timeZone=\{timeZone\}/);
  assert.match(locale, /siteOutageEvidence:\s*\{[\s\S]*?title: "Report a system outage"/);
  assert.match(locale, /projectTimeZoneInput: "Times use the project time zone: \{timeZone\}\."/);
  assert.match(locale, /siteOutageEvidence:\s*\{[\s\S]*?title: "تسجيل انقطاع في النظام"/);
  assert.match(locale, /projectTimeZoneInput: "تُفسَّر الأوقات حسب المنطقة الزمنية للمشروع: \{timeZone\}\."/);
});

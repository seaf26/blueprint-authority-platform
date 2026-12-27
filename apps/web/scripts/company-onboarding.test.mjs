import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { requestWithCurrentSession } from "../src/server/auth/dashboard-data.mjs";

const read = (path) => readFile(new URL(`../src/${path}`, import.meta.url), "utf8");

const session = {
  access_token: "server-token",
  refresh_token: "refresh-token",
  access_token_id: "access-id",
  access_token_expires_at: "2030-01-01T00:00:00.000Z",
  refresh_token_expires_at: null,
  expires_in: 300,
};
const dependencies = {
  getSessionCredentials: async () => session,
  refreshTokens: async () => null,
  rotateSession: async () => false,
  now: () => Date.parse("2029-01-01T00:00:00.000Z"),
};

test("the shared session request carries the server-held bearer token and reports an unauthenticated session", async () => {
  let seen = null;
  const ok = await requestWithCurrentSession("handle", dependencies, async (token) => {
    seen = token;
    return new Response("{}", { status: 200 });
  });
  assert.equal(ok.status, "response");
  assert.equal(seen, "server-token");
  assert.deepEqual(await requestWithCurrentSession("", dependencies, async () => new Response("{}")), { status: "unauthenticated" });
  assert.deepEqual(await requestWithCurrentSession("handle", { ...dependencies, getSessionCredentials: async () => null }, async () => new Response("{}")), { status: "unauthenticated" });
});

test("signed-in onboarding commands require same origin, the CSRF token and a session; public steps are same-origin only", async () => {
  const helpers = await read("server/onboarding/route-helpers.ts");
  const sessionCommand = helpers.slice(helpers.indexOf("export async function sessionCommand"), helpers.indexOf("export async function sessionRead"));
  assert.match(sessionCommand, /requestHasTrustedOrigin\(request\) \|\| !requestHasValidCsrf\(request\)/);
  assert.match(sessionCommand, /SESSION_COOKIE/);
  const publicCommand = helpers.slice(helpers.indexOf("export async function publicCommand"), helpers.indexOf("/** A signed-in multipart command"));
  assert.match(publicCommand, /requestHasTrustedOrigin\(request\)/);
  assert.doesNotMatch(publicCommand, /SESSION_COOKIE/);
  // Bodies are exact: unknown keys and missing required keys are rejected before the API is called.
  assert.match(helpers, /keys\.some\(\(key\) => !Object\.hasOwn\(spec, key\)\)/);
});

test("the BFF never returns tokens or raw API bodies to the browser", async () => {
  const api = await read("server/onboarding/onboarding-api.ts");
  assert.match(api, /record\.data \?\? null/);
  assert.match(api, /record\.error\?\.code/);
  assert.doesNotMatch(api, /access_token.*NextResponse|return response\.json/);
  const helpers = await read("server/onboarding/route-helpers.ts");
  assert.match(helpers, /"Cache-Control": "private, no-store"/);
});

test("every onboarding route maps to exactly the documented API operation", async () => {
  const expectations = [
    ["app/api/platform/companies/route.ts", ["/api/v1/platform/companies", "company_types", "first_administrator_email"]],
    ["app/api/platform/companies/[companyId]/subscription/route.ts", ["subscription:activate", "valid_until"]],
    ["app/api/company/members/route.ts", ["/api/v1/company/members"]],
    ["app/api/company/invitations/route.ts", ["/api/v1/company/invitations", "COMPANY_ADMINISTRATOR", "COMPANY_BILLING_ADMINISTRATOR"]],
    ["app/api/company/invitations/[invitationId]/[action]/route.ts", ["commands:${action}", '["resend", "revoke"]']],
    ["app/api/consultant-companies/route.ts", ["/api/v1/consultant-companies"]],
    ["app/api/projects/[projectId]/design-appointments/route.ts", ["/design-appointments", "consultant_company_id"]],
    ["app/api/projects/[projectId]/design-appointments/[appointmentId]/end/route.ts", ["commands:end"]],
    ["app/api/contracts/[contractId]/execution-appointments/route.ts", ["/execution-appointments", "consultant_company_id"]],
    ["app/api/contracts/[contractId]/execution-appointments/[appointmentId]/end/route.ts", ["commands:end"]],
    ["app/api/tenders/[tenderId]/opening-session/route.ts", ["/opening-session"]],
    ["app/api/tenders/[tenderId]/opening-session/bids/[bidId]/financial-offer/route.ts", ["onboardingSessionDownload", "financial-offer"]],
    ["app/api/tenders/[tenderId]/opening-session/minutes/route.ts", ["total_minor", "opening-session/minutes"]],
    ["app/api/tenders/[tenderId]/opening-session/minutes/[minutesId]/confirm/route.ts", ["commands:confirm"]],
    ["app/api/tenders/[tenderId]/letter-of-award/route.ts", ["/letter-of-award", "bid_id", "reason"]],
    ["app/api/tenders/[tenderId]/letter-of-award/respond/route.ts", ["commands:respond", "accept", "decline"]],
    ["app/api/tenders/[tenderId]/contract-draft/route.ts", ["sessionMultipartCommand", "terms_file", "retention_basis_points"]],
    ["app/api/contracts/[contractId]/draft/route.ts", ["/draft"]],
    ["app/api/contracts/[contractId]/draft/boq/route.ts", ["unit_rate_minor", '"PUT"']],
    ["app/api/contracts/[contractId]/draft/commercial-terms/route.ts", ["commercial-terms", '"PUT"']],
    ["app/api/contracts/[contractId]/draft/payment-rules/route.ts", ["draft/payment-rules", "after_retention", '"PUT"']],
    ["app/api/contracts/[contractId]/signatures/route.ts", ["content_digest", "/signatures"]],
    ["app/api/contracts/[contractId]/payment-ipc-claims/[claimId]/money-preview/route.ts", ["money-preview"]],
    ["app/api/onboarding/[step]/route.ts", ["/api/v1/invitations/accept", "/api/v1/auth/forgot-password", "/api/v1/auth/reset-password"]],
  ];
  for (const [path, fragments] of expectations) {
    const source = await read(path);
    for (const fragment of fragments) assert.ok(source.includes(fragment), `${path} should contain ${fragment}`);
  }
});

test("onboarding pages exist in both languages and the sidebar offers them to the right companies", async () => {
  const nav = await read("navigation/sidebar/sidebar-items.ts");
  assert.match(nav, /id: "platform-companies"[\s\S]*visibleForCompanyTypes: \["Platform"\]/);
  assert.match(nav, /id: "company-members"[\s\S]*visibleForCompanyTypes: \["Owner", "Consultant", "Contractor"\]/);
  const locale = await read("lib/i18n/dashboard-locale.ts");
  assert.equal((locale.match(/platformCompanies:/g) ?? []).length, 2);
  assert.equal((locale.match(/companyMembers:/g) ?? []).length, 2);
  const copy = await read("lib/i18n/onboarding-copy.ts");
  assert.match(copy, /const ar: OnboardingCopy/);
  assert.match(copy, /onboardingMessages: Record<DashboardLocale, OnboardingCopy>/);
  for (const page of ["auth/v2/set-password", "auth/v2/forgot-password", "auth/v2/reset-password"]) {
    const source = await read(`app/(main)/${page}/page.tsx`);
    assert.match(source, /dir=\{locale === "ar" \? "rtl" : "ltr"\}/);
    assert.match(source, /robots: \{ index: false, follow: false \}/);
  }
});

test("the public password form never sends the token or password anywhere except the same-origin onboarding route", async () => {
  const form = await read("app/(main)/auth/_components/onboarding-form.tsx");
  assert.match(form, /"\/api\/onboarding\/accept"/);
  assert.doesNotMatch(form, /localStorage|sessionStorage|console\./);
  assert.match(form, /credentials: "same-origin"/);
});

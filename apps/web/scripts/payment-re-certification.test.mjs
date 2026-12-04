import { certifyPaymentIpcClaimAsRe, downloadReQsDecisionEvidence, loadPendingReIpcClaims, returnPaymentIpcClaimToQs } from "../src/server/auth/dashboard-data.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const bff = new URL("../src/server/auth/bff.ts", import.meta.url);
const queueRoute = new URL(
  "../src/app/api/contracts/[contractId]/payment-ipc-claims/re-queue/route.ts",
  import.meta.url,
);
const commandRoute = new URL(
  "../src/app/api/contracts/[contractId]/payment-ipc-claims/[claimId]/re-certify/route.ts",
  import.meta.url,
);
const returnRoute = new URL(
  "../src/app/api/contracts/[contractId]/payment-ipc-claims/[claimId]/return-to-qs/route.ts",
  import.meta.url,
);
const evidenceRoute = new URL(
  "../src/app/api/contracts/[contractId]/payment-ipc-claims/[claimId]/lines/[lineId]/evidence/[fileVersionId]/route.ts",
  import.meta.url,
);
const dashboard = new URL(
  "../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/re-ipc-certification-queue.tsx",
  import.meta.url,
);
const page = new URL(
  "../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/page.tsx",
  import.meta.url,
);
const locale = new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url);
const phaseContract = new URL("../../../contracts/openapi/phases/payments-closeout.yaml", import.meta.url);
const rootContract = new URL("../../../contracts/openapi/v1.yaml", import.meta.url);
const routeInventory = new URL("../../../contracts/fixtures/api-route-inventory.fixture.json", import.meta.url);

test("RE payment BFF keeps queue and certification session-bound with exact versions", async () => {
  const source = await readFile(bff, "utf8");
  assert.match(source, /export async function pendingReIpcClaims/);
  assert.match(source, /export async function certifyPaymentIpcClaimAsRe/);
  assert.match(source, /payment-ipc-claims\/re-queue/);
  assert.match(source, /commands:re-certify/);
  assert.match(source, /export async function returnPaymentIpcClaimToQs/);
  assert.match(source, /commands:return-to-qs/);
  assert.match(source, /"Idempotency-Key": value\.commandId/);
  assert.match(source, /expectedBusinessVersion: value\.expectedBusinessVersion/);
  assert.match(source, /expectedConcurrencyVersion: value\.expectedConcurrencyVersion/);
});

test("RE payment BFF routes require the session and reject untrusted mutation requests", async () => {
  const [read, command, returned] = await Promise.all([readFile(queueRoute, "utf8"), readFile(commandRoute, "utf8"), readFile(returnRoute, "utf8")]);
  for (const source of [read, command]) {
    assert.match(source, /readCookie\(request\.headers\.get\("cookie"\), SESSION_COOKIE\)/);
    assert.match(source, /Cache-Control": "private, no-store/);
    assert.doesNotMatch(source, /access_token|companyId|roleId|actorId|storageLocator/);
  }
  assert.match(command, /requestHasTrustedOrigin\(request\)\s*\|\|\s*!requestHasValidCsrf\(request\)/);
  assert.match(command, /request\.headers\.get\("idempotency-key"\) !== value\.commandId/);
  assert.match(command, /expectedConcurrencyVersion/);
  assert.match(returned, /requestHasTrustedOrigin\(request\)\s*\|\|\s*!requestHasValidCsrf\(request\)/);
  assert.match(returned, /readCookie\(request\.headers\.get\("cookie"\), SESSION_COOKIE\)/);
  assert.match(returned, /const expected = \["commandId", "comments", "expectedBusinessVersion", "expectedConcurrencyVersion"\]/);
  assert.match(returned, /Object\.keys\(value\)\.sort\(\)\.join\(","\) !== expected\.join\(","\)/);
  assert.match(returned, /request\.headers\.get\("idempotency-key"\) !== value\.commandId/);
  assert.match(returned, /headers: \{ "Cache-Control": "private, no-store" \}/);
  assert.match(returned, /comments\.trim\(\)\.length < 5/);
  assert.match(returned, /returnPaymentIpcClaimToQs\(handle/);
});

test("RE dashboard retains retry identity and describes only the certified amount and clock start", async () => {
  const [source, pageSource, localeSource] = await Promise.all([readFile(dashboard, "utf8"), readFile(page, "utf8"), readFile(locale, "utf8")]);
  assert.match(pageSource, /ReIpcCertificationQueue/);
  assert.match(source, /useRef<Record<string, Command>>/);
  assert.match(source, /<details[\s\S]*?onToggle=\{\(event\) =>/);
  assert.match(source, /expandedClaims\?\.\[item\.claimId\]/);
  assert.match(source, /focus-visible:ring-2/);
  assert.match(source, /copy\.reviewClaim/);
  assert.match(source, /copy\.paymentTermsUnavailableTitle/);
  assert.match(source, /copy\.paymentTermsUnavailableDescription/);
  assert.match(source, /copy\.submitted\} <bdi dir="ltr">\{formatQuantity\(item\.submittedQuantity, locale\)\}<\/bdi>/);
  assert.match(source, /copy\.qsCertified\}[\s\S]*?\{formatQuantity\(item\.certifiedQuantity, locale\)\}/);
  assert.match(source, /copy\.qsDecision\}[\s\S]*?item\.qsCertifiedAt/);
  assert.match(source, /motion-reduce:transition-none/);
  assert.match(source, /"Idempotency-Key": commandId/);
  assert.match(source, /copy\.unconfirmed/);
  assert.match(source, /copy\.recorded/);
  assert.match(source, /copy\.gradeBCondition/);
  assert.match(source, /copy\.conditionDoesNotBlock/);
  assert.match(source, /copy\.conditionResponsibleCompany[\s\S]*?condition\.responsibleCompanyId/);
  assert.match(source, /line\.qsLineDecision\.measuredQuantity/);
  assert.match(source, /line\.qsLineDecision\.reductionReason/);
  assert.match(source, /copy\.legacyQsLineDecision/);
  assert.match(source, /copy\.returnComments/);
  assert.match(source, /returnToQs\(item\)/);
  assert.match(source, /payment-ipc-claims\/\$\{encodeURIComponent\(item\.claimId\)\}\/return-to-qs/);
  assert.match(source, /copy\.returnedToQs/);
  assert.match(source, /lang=\{locale\} dir=\{locale === "ar" \? "rtl" : "ltr"\}/);
  assert.match(source, /formatProjectDateTime\(item\.qsCertifiedAt, locale, timeZone\)/);
  assert.match(source, /<bdi dir="ltr">\{formatQuantity\(item\.certifiedQuantity, locale\)\}<\/bdi>/);
  assert.match(source, /copy\.acceptedSource\} <bdi dir="ltr">\{line\.acceptedQuantityRef\.recordId\}<\/bdi>/);
  assert.match(source, /<bdi dir="ltr">\{line\.acceptedQuantityRef\.businessVersion\}<\/bdi>/);
  assert.match(source, /<bdi dir="ltr">\{formatQuantity\(line\.acceptedQuantity, locale\)\} \{line\.unit\}<\/bdi>/);
  assert.match(localeSource, /Payment clock starts \{date\}\. No due date is calculated here\./);
  assert.match(localeSource, /تبدأ ساعة السداد في \{date\}\. لا يُحسب موعد الاستحقاق هنا\./);
  // Contracts now carry a payment period (set while drafting), so the RE banner explains it instead of saying it is missing.
  assert.match(localeSource, /Certifying starts the payment period/);
  assert.match(localeSource, /الاعتماد يبدأ مدة السداد/);
  assert.doesNotMatch(localeSource, /Payment period is not configured/);
  assert.match(localeSource, /returnedToQs:/);
  assert.match(localeSource, /reviewClaim: "Review claim"/);
  assert.match(localeSource, /reviewClaim: "مراجعة المطالبة"/);
  assert.doesNotMatch(source, /amount due|Partially Paid|Paid/);
});

test("RE return command is present in the phase/root contract and API route inventory", async () => {
  const [phase, root, inventory] = await Promise.all([
    readFile(phaseContract, "utf8"),
    readFile(rootContract, "utf8"),
    readFile(routeInventory, "utf8"),
  ]);
  const path = "/api/v1/contracts/{contractId}/payment-ipc-claims/{claimId}/commands:return-to-qs";
  assert.ok(phase.includes(path));
  assert.ok(root.includes(path));
  assert.match(inventory, /"uri": "api\/v1\/contracts\/\{contractId\}\/payment-ipc-claims\/\{claimId\}\/commands:return-to-qs"/);
  assert.match(inventory, /"name": "payments\.ipc-claims\.return-to-qs"/);
  assert.match(phase, /IpcClaimReReturnEnvelope/);
  assert.match(phase, /IpcClaimReReturnResultEnvelope/);
});

test("RE queue projection preserves exact accepted source provenance and strips unneeded identity", async () => {
  const calls = [];
  const result = await loadPendingReIpcClaims(
    "session",
    {
      getSessionCredentials: async () => ({
        access_token: "token",
        access_token_expires_at: new Date(Date.now() + 60_000).toISOString(),
      }),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestPendingReIpcClaims: async (token, contractId) => {
        calls.push({ token, contractId });
        return Response.json({
          data: [
            {
              claimId: "11111111-1111-4111-8111-111111111111",
              businessVersion: 2,
              concurrencyVersion: 2,
              submittedAt: "2026-10-28T10:00:00Z",
              submittedQuantity: "9.000000000",
              certifiedQuantity: "8.000000000",
              qsCertifiedAt: "2026-10-28T10:30:00Z",
              contractorName: "must not be projected",
              lines: [
                {
                  claimLineId: "66666666-6666-4666-8666-666666666666",
                  workItemId: "22222222-2222-4222-8222-222222222222",
                  acceptedQuantityRef: {
                    recordType: "accepted-quantity",
                    recordId: "55555555-5555-4555-8555-555555555555",
                    businessVersion: 4,
                  },
                  acceptedQuantity: "9.000000000",
                  unit: "m3",
                  submittedQuantity: "9.000000000",
                  qsLineDecision: {
                    certifiedQuantity: "8.500000000",
                    measuredQuantity: "8.750000000",
                    reductionReason: "Measurement supports a lower certified quantity.",
                  },
                  qsEvidenceFileVersionIds: ["77777777-7777-4777-8777-777777777777"],
                  conditions: [{
                    description: "Repair the exposed starter bars before the next pour.",
                    responsibleCompanyId: "44444444-4444-4444-8444-444444444444",
                    status: "open",
                    storageLocator: "must not be projected",
                  }],
                  storageLocator: "must not be projected",
                },
              ],
            },
          ],
        });
      },
    },
    "33333333-3333-4333-8333-333333333333",
  );
  assert.equal(result.status, "ready");
  assert.equal(calls[0].token, "token");
  assert.equal(calls[0].contractId, "33333333-3333-4333-8333-333333333333");
  assert.deepEqual(result.items[0], {
    claimId: "11111111-1111-4111-8111-111111111111",
    businessVersion: 2,
    concurrencyVersion: 2,
    submittedAt: "2026-10-28T10:00:00Z",
    submittedQuantity: "9.000000000",
    certifiedQuantity: "8.000000000",
    qsCertifiedAt: "2026-10-28T10:30:00Z",
    lines: [{
      claimLineId: "66666666-6666-4666-8666-666666666666",
      workItemId: "22222222-2222-4222-8222-222222222222",
      acceptedQuantityRef: {
        recordId: "55555555-5555-4555-8555-555555555555",
        businessVersion: 4,
      },
      acceptedQuantity: "9.000000000",
      unit: "m3",
      submittedQuantity: "9.000000000",
      qsLineDecision: {
        certifiedQuantity: "8.500000000",
        measuredQuantity: "8.750000000",
        reductionReason: "Measurement supports a lower certified quantity.",
      },
      conditions: [{
        description: "Repair the exposed starter bars before the next pour.",
        responsibleCompanyId: "44444444-4444-4444-8444-444444444444",
        status: "open",
      }],
      qsEvidenceFileVersionIds: ["77777777-7777-4777-8777-777777777777"],
    }],
  });
  assert.equal(result.items[0].lines[0].qsLineDecision.measuredQuantity, "8.750000000");

  const malformed = await loadPendingReIpcClaims("session", {
    getSessionCredentials: async () => ({ access_token: "token", access_token_expires_at: new Date(Date.now() + 60_000).toISOString() }),
    refreshTokens: async () => null,
    rotateSession: async () => false,
    requestPendingReIpcClaims: async () => Response.json({ data: [{
      claimId: "11111111-1111-4111-8111-111111111111", businessVersion: 2, concurrencyVersion: 2,
      submittedAt: "2026-10-28T10:00:00Z", submittedQuantity: "9.000000000", certifiedQuantity: "8.000000000",
      qsCertifiedAt: "2026-10-28T10:30:00Z", lines: [{
        claimLineId: "66666666-6666-4666-8666-666666666666", workItemId: "22222222-2222-4222-8222-222222222222",
        acceptedQuantityRef: { recordType: "accepted-quantity", recordId: "55555555-5555-4555-8555-555555555555", businessVersion: 4 },
        acceptedQuantity: "9.000000000", unit: "m3", submittedQuantity: "9.000000000",
        qsLineDecision: { certifiedQuantity: "8", measuredQuantity: null, reductionReason: null },
        conditions: [], qsEvidenceFileVersionIds: [],
      }],
    }] }),
  }, "33333333-3333-4333-8333-333333333333");
  assert.equal(malformed.status, "unavailable");
});

test("RE evidence adapter rejects unsafe streams and accepts only bounded private byte responses", async () => {
  const ids = [
    "33333333-3333-4333-8333-333333333333",
    "11111111-1111-4111-8111-111111111111",
    "66666666-6666-4666-8666-666666666666",
    "77777777-7777-4777-8777-777777777777",
  ];
  const makeDependencies = (response, calls) => ({
    getSessionCredentials: async () => ({
      access_token: "token",
      access_token_expires_at: new Date(Date.now() + 60_000).toISOString(),
    }),
    refreshTokens: async () => null,
    rotateSession: async () => false,
    requestReQsDecisionEvidence: async (...args) => {
      calls.push(args);
      return response;
    },
  });
  const bytes = new Response(new Uint8Array([1, 2, 3]), {
    headers: {
      "content-type": "application/octet-stream",
      "content-disposition": 'attachment; filename="evidence.pdf"',
      "content-length": "3",
      "cache-control": "private, no-store, max-age=0",
      "x-content-type-options": "nosniff",
    },
  });
  const calls = [];
  assert.equal((await downloadReQsDecisionEvidence("session", makeDependencies(bytes, calls), ...ids)).status, "ready");
  assert.equal(calls.length, 1);
  assert.equal((await downloadReQsDecisionEvidence("session", makeDependencies(new Response("bad"), []), "bad", ...ids.slice(1))).status, "inaccessible");
  const truncated = new Response(new Uint8Array([1]), { headers: { ...Object.fromEntries(bytes.headers), "content-length": "1", "cache-control": "public" } });
  assert.equal((await downloadReQsDecisionEvidence("session", makeDependencies(truncated, []), ...ids)).status, "unavailable");
});

test("RE QS evidence preview uses the authenticated same-origin private route", async () => {
  const [route, dashboardSource] = await Promise.all([readFile(evidenceRoute, "utf8"), readFile(dashboard, "utf8")]);
  assert.match(route, /readCookie\(request\.headers\.get\("cookie"\), SESSION_COOKIE\)/);
  assert.match(route, /downloadReQsDecisionEvidence\(handle, contractId, claimId, lineId, fileVersionId\)/);
  assert.match(route, /Cache-Control": "private, no-store, max-age=0/);
  assert.match(route, /Content-Length/);
  assert.match(dashboardSource, /<SiteEvidencePreview/);
  assert.match(dashboardSource, /payment-ipc-claims\/\$\{encodeURIComponent\(item\.claimId\)\}\/lines/);
  assert.match(dashboardSource, /line\.qsEvidenceFileVersionIds\.map/);
});

test("RE certification adapter forwards exact versions and accepts the original clock origin on retry", async () => {
  let requested;
  const result = await certifyPaymentIpcClaimAsRe(
    "session",
    {
      getSessionCredentials: async () => ({
        access_token: "token",
        access_token_expires_at: new Date(Date.now() + 60_000).toISOString(),
      }),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestPaymentIpcReCertification: async (token, input) => {
        requested = { token, ...input };
        return Response.json({
          data: {
            state: "re-certified",
            outcome: "historical-result",
            certifiedQuantity: "8.000000000",
            clockStartedAt: "2026-10-28T10:30:00Z",
          },
        });
      },
    },
    {
      contractId: "33333333-3333-4333-8333-333333333333",
      claimId: "11111111-1111-4111-8111-111111111111",
      commandId: "44444444-4444-4444-8444-444444444444",
      expectedBusinessVersion: 2,
      expectedConcurrencyVersion: 2,
    },
  );
  assert.equal(result.status, "replayed");
  assert.deepEqual(result.certification, { certifiedQuantity: "8.000000000", clockStartedAt: "2026-10-28T10:30:00Z" });
  assert.deepEqual(requested, {
    token: "token",
    contractId: "33333333-3333-4333-8333-333333333333",
    claimId: "11111111-1111-4111-8111-111111111111",
    commandId: "44444444-4444-4444-8444-444444444444",
    expectedBusinessVersion: 2,
    expectedConcurrencyVersion: 2,
  });
});

test("RE return adapter pins exact claim and QS decision context on an identical retry", async () => {
  let requested;
  const result = await returnPaymentIpcClaimToQs("session", {
    getSessionCredentials: async () => ({ access_token: "token", access_token_expires_at: new Date(Date.now() + 60_000).toISOString() }),
    refreshTokens: async () => null,
    rotateSession: async () => false,
    requestPaymentIpcReturnToQs: async (token, input) => {
      requested = { token, ...input };
      return Response.json({ data: {
        reference: { recordType: "ipc-re-return", recordId: "88888888-8888-4888-8888-888888888888", businessVersion: 1 },
        target: { recordType: "ipc-version", recordId: "11111111-1111-4111-8111-111111111111", businessVersion: 2 },
        qsDecisionId: "77777777-7777-4777-8777-777777777777", eventId: "66666666-6666-4666-8666-666666666666",
        status: "returned-to-qs", comments: "Please review the measured quantity.", returnedAt: "2026-10-28T10:30:00Z", outcome: "historical-result",
      } });
    },
  }, {
    contractId: "33333333-3333-4333-8333-333333333333", claimId: "11111111-1111-4111-8111-111111111111",
    commandId: "44444444-4444-4444-8444-444444444444", expectedBusinessVersion: 2, expectedConcurrencyVersion: 2,
    comments: "  Please review the measured quantity.  ",
  });
  assert.equal(result.status, "replayed");
  assert.equal(result.returnRecord.returnedAt, "2026-10-28T10:30:00Z");
  assert.equal(result.returnRecord.comments, "Please review the measured quantity.");
  assert.deepEqual(requested, {
    token: "token", contractId: "33333333-3333-4333-8333-333333333333", claimId: "11111111-1111-4111-8111-111111111111",
    commandId: "44444444-4444-4444-8444-444444444444", expectedBusinessVersion: 2, expectedConcurrencyVersion: 2,
    comments: "Please review the measured quantity.",
  });
});

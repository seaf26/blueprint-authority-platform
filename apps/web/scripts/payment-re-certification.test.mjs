import { certifyPaymentIpcClaimAsRe, loadPendingReIpcClaims } from "../src/server/auth/dashboard-data.mjs";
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
const dashboard = new URL(
  "../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/re-ipc-certification-queue.tsx",
  import.meta.url,
);
const page = new URL(
  "../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/page.tsx",
  import.meta.url,
);

test("RE payment BFF keeps queue and certification session-bound with exact versions", async () => {
  const source = await readFile(bff, "utf8");
  assert.match(source, /export async function pendingReIpcClaims/);
  assert.match(source, /export async function certifyPaymentIpcClaimAsRe/);
  assert.match(source, /payment-ipc-claims\/re-queue/);
  assert.match(source, /commands:re-certify/);
  assert.match(source, /"Idempotency-Key": value\.commandId/);
  assert.match(source, /expectedBusinessVersion: value\.expectedBusinessVersion/);
  assert.match(source, /expectedConcurrencyVersion: value\.expectedConcurrencyVersion/);
});

test("RE payment BFF routes require the session and reject untrusted mutation requests", async () => {
  const [read, command] = await Promise.all([readFile(queueRoute, "utf8"), readFile(commandRoute, "utf8")]);
  for (const source of [read, command]) {
    assert.match(source, /readCookie\(request\.headers\.get\("cookie"\), SESSION_COOKIE\)/);
    assert.match(source, /Cache-Control": "private, no-store/);
    assert.doesNotMatch(source, /access_token|companyId|roleId|actorId|storageLocator/);
  }
  assert.match(command, /requestHasTrustedOrigin\(request\)\s*\|\|\s*!requestHasValidCsrf\(request\)/);
  assert.match(command, /request\.headers\.get\("idempotency-key"\) !== value\.commandId/);
  assert.match(command, /expectedConcurrencyVersion/);
});

test("RE dashboard retains retry identity and describes only the certified amount and clock start", async () => {
  const [source, pageSource] = await Promise.all([readFile(dashboard, "utf8"), readFile(page, "utf8")]);
  assert.match(pageSource, /ReIpcCertificationQueue/);
  assert.match(source, /useRef<Record<string, Command>>/);
  assert.match(source, /"Idempotency-Key": commandId/);
  assert.match(source, /Retry the same action safely/);
  assert.match(source, /payment clock starts/i);
  assert.match(source, /Open Grade B condition/);
  assert.match(source, /does not block certification/i);
  assert.doesNotMatch(source, /amount due|Partially Paid|Paid/);
});

test("RE queue projection validates quantities and strips unneeded source identity", async () => {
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
                  workItemId: "22222222-2222-4222-8222-222222222222",
                  unit: "m3",
                  submittedQuantity: "9.000000000",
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
      workItemId: "22222222-2222-4222-8222-222222222222",
      unit: "m3",
      submittedQuantity: "9.000000000",
      conditions: [{
        description: "Repair the exposed starter bars before the next pour.",
        responsibleCompanyId: "44444444-4444-4444-8444-444444444444",
        status: "open",
      }],
    }],
  });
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

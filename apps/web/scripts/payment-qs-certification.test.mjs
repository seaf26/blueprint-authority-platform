import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const bff = new URL("../src/server/auth/bff.ts", import.meta.url);
const queueRoute = new URL("../src/app/api/contracts/[contractId]/payment-ipc-claims/qs-queue/route.ts", import.meta.url);
const commandRoute = new URL(
  "../src/app/api/contracts/[contractId]/payment-ipc-claims/[claimId]/qs-certify/route.ts",
  import.meta.url,
);
const queue = new URL(
  "../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/qs-ipc-certification-queue.tsx",
  import.meta.url,
);

test("QS payment BFF keeps the queue session-bound and forwards only exact claim versions", async () => {
  const source = await readFile(bff, "utf8");
  assert.match(source, /export async function pendingQsIpcClaims/);
  assert.match(source, /export async function certifyPaymentIpcClaimQuantity/);
  assert.match(source, /payment-ipc-claims\/qs-queue/);
  assert.match(source, /commands:qs-certify/);
  assert.match(source, /"Idempotency-Key": value\.commandId/);
  assert.match(source, /expectedBusinessVersion: value\.expectedBusinessVersion/);
  assert.match(source, /expectedConcurrencyVersion: value\.expectedConcurrencyVersion/);
});

test("QS payment routes require an opaque session and reject untrusted mutation requests", async () => {
  const [read, command] = await Promise.all([readFile(queueRoute, "utf8"), readFile(commandRoute, "utf8")]);
  for (const source of [read, command]) {
    assert.match(source, /readCookie\(request\.headers\.get\("cookie"\), SESSION_COOKIE\)/);
    assert.match(source, /Cache-Control": "private, no-store/);
    assert.doesNotMatch(source, /access_token|companyId|roleId|actorId|storageLocator/);
  }
  assert.match(command, /requestHasTrustedOrigin\(request\)\s*\|\|\s*!requestHasValidCsrf\(request\)/);
  assert.match(command, /request\.headers\.get\("idempotency-key"\) !== value\.commandId/);
  assert.match(command, /Object\.keys\(value\)\.sort\(\)\.join\(","\) !== expected\.join\(","\)/);
});

test("QS dashboard retains the idempotency key across ambiguous outcomes and only offers quantity certification", async () => {
  const source = await readFile(queue, "utf8");
  assert.match(source, /useRef<Record<string, Command>>/);
  assert.match(source, /credentials: "same-origin"/);
  assert.match(source, /"X-CSRF-Token": csrf\(\), "Idempotency-Key": commandId/);
  assert.match(source, /expectedBusinessVersion: item\.businessVersion/);
  assert.match(source, /expectedConcurrencyVersion: item\.concurrencyVersion/);
  assert.match(source, /Retry the same quantity and reason safely/);
  assert.match(source, /A reduced quantity requires a reason/);
  assert.match(source, /Open Grade B condition/);
  assert.match(source, /does not block certification/i);
});

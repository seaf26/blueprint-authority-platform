import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  discardPaymentIpcClaimDraft,
  loadPaymentIpcClaimDrafts,
  savePaymentIpcClaimDraft,
} from "../src/server/auth/dashboard-data.mjs";

const contractId = "00000000-0000-4000-8000-000000000001";
const workItemId = "00000000-0000-4000-8000-000000000002";
const draftId = "00000000-0000-4000-8000-000000000003";
const quantityId = "00000000-0000-4000-8000-000000000004";
const line = { acceptedQuantityId: quantityId, acceptedQuantityBusinessVersion: 2, claimedQuantity: "3.250000000" };
const serverDraft = { draftId, workItemId, businessVersion: 1, state: "active", lines: [line], recordedAt: "2026-11-10T12:00:00.000Z" };

function dependencies(request) {
  return {
    getSessionCredentials: async () => ({ access_token: "local-token", refresh_token: "refresh", access_token_expires_at: "2099-01-01T00:00:00.000Z" }),
    refreshTokens: async () => null,
    rotateSession: async () => false,
    now: () => Date.parse("2026-11-10T00:00:00.000Z"),
    ...request,
  };
}

test("server draft list accepts exact scoped fields and rejects unknown financial fields", async () => {
  const good = await loadPaymentIpcClaimDrafts("session", dependencies({
    requestPaymentIpcClaimDrafts: async () => new Response(JSON.stringify({ items: [serverDraft] }), { status: 200 }),
  }), contractId);
  assert.deepEqual(good, { status: "ready", items: [serverDraft] });

  const unsafe = await loadPaymentIpcClaimDrafts("session", dependencies({
    requestPaymentIpcClaimDrafts: async () => new Response(JSON.stringify({ items: [{ ...serverDraft, amount: "must never be surfaced" }] }), { status: 200 }),
  }), contractId);
  assert.deepEqual(unsafe, { status: "unavailable" });
});

test("save and discard bind exact versions and idempotency keys", async () => {
  let receivedSave;
  const saved = await savePaymentIpcClaimDraft("session", dependencies({
    requestSavePaymentIpcClaimDraft: async (_token, input) => {
      receivedSave = input;
      return new Response(JSON.stringify({ data: serverDraft }), { status: 201 });
    },
  }), { contractId, workItemId, commandId: "00000000-0000-4000-8000-000000000005", expectedVersion: 0, lines: [line] });
  assert.equal(saved.status, "saved");
  assert.equal(receivedSave.expectedVersion, 0);
  assert.equal(receivedSave.lines[0].acceptedQuantityId, quantityId);

  let receivedDiscard;
  const discarded = await discardPaymentIpcClaimDraft("session", dependencies({
    requestDiscardPaymentIpcClaimDraft: async (_token, input) => {
      receivedDiscard = input;
      return new Response(JSON.stringify({ data: { ...serverDraft, businessVersion: 2, state: "discarded", lines: [] } }), { status: 200 });
    },
  }), { contractId, workItemId, commandId: "00000000-0000-4000-8000-000000000006", expectedVersion: 1 });
  assert.equal(discarded.status, "discarded");
  assert.equal(receivedDiscard.expectedVersion, 1);
});

test("Contractor UI only submits the exact saved draft version and keeps unsaved edits guarded", async () => {
  const source = await readFile(new URL("../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/contractor-ipc-claims.tsx", import.meta.url), "utf8");
  const api = await readFile(new URL("../src/app/api/contracts/[contractId]/payment-ipc-claims/route.ts", import.meta.url), "utf8");
  const submit = await readFile(new URL("../../api/app/Modules/Payments/Services/SubmitIpcClaim.php", import.meta.url), "utf8");

  assert.match(source, /draftBusinessVersion: activeSavedDraft!.businessVersion/);
  assert.match(source, /!draftMatchesCurrent()/);
  assert.match(source, /useUnsavedDashboardNavigation\(copy\.leaveUnsavedConfirm\)/);
  assert.match(source, /markDirty\(`contractor-ipc:\$\{selectedWorkItemRef\}`\)/);
  assert.match(source, /clearDirty\(`contractor-ipc:\$\{selectedWorkItemRef\}`\)/);
  assert.match(api, /draftBusinessVersion/);
  assert.match(submit, /payments\.ipc\.draft\.submit/);
  assert.match(submit, /draftVersionLines/);
});

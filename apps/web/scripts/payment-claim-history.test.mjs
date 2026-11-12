import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { loadContractorIpcClaimHistory } from "../src/server/auth/dashboard-data.mjs";

const bff = new URL("../src/server/auth/bff.ts", import.meta.url);
const route = new URL("../src/app/api/contracts/[contractId]/payment-ipc-claims/contractor-history/route.ts", import.meta.url);
const panel = new URL(
  "../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/contractor-ipc-claim-history.tsx",
  import.meta.url,
);
const submitForm = new URL(
  "../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/contractor-ipc-claims.tsx",
  import.meta.url,
);
const locale = new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url);
const apiService = new URL("../../api/app/Modules/Payments/Services/ReadContractorIpcClaimHistory.php", import.meta.url);
const repository = new URL("../../api/app/Modules/Payments/Repositories/Eloquent/EloquentIpcClaimRepository.php", import.meta.url);
const openapi = new URL("../../../contracts/openapi/phases/payments-closeout.yaml", import.meta.url);
const inventory = new URL("../../../contracts/fixtures/api-route-inventory.fixture.json", import.meta.url);

const sample = () => ({
  claimRef: { recordType: "ipc-version", recordId: "11111111-1111-4111-8111-111111111111", businessVersion: 1 },
  contractBusinessVersion: 2,
  state: "submitted",
  stage: "re-certified",
  submittedAt: "2026-11-09T08:00:00Z",
  submittedQuantity: "8.500000000",
  qsDecision: {
    recordType: "ipc-qs-decision",
    recordId: "22222222-2222-4222-8222-222222222222",
    businessVersion: 1,
    certifiedQuantity: "8.000000000",
    decidedAt: "2026-11-09T09:00:00Z",
    lines: [{
      claimLineId: "77777777-7777-4777-8777-777777777777",
      unit: "m3",
      claimedQuantity: "8.500000000",
      certifiedQuantity: "8.000000000",
      measuredQuantity: "8.100000000",
      reductionReason: "Measured completed work is lower than the submitted quantity.",
    }],
  },
  reCertification: {
    recordType: "ipc-re-certification",
    recordId: "33333333-3333-4333-8333-333333333333",
    businessVersion: 1,
    certifiedAt: "2026-11-09T10:00:00Z",
  },
  ownerInstruction: null,
  reReturn: null,
  revisionOf: null,
  supersededBy: null,
});

function dependencies(response) {
  return {
    getSessionCredentials: async () => ({ access_token: "synthetic-token", access_token_expires_at: new Date(Date.now() + 60_000).toISOString() }),
    refreshTokens: async () => null,
    rotateSession: async () => false,
    requestContractorIpcClaimHistory: async () => response,
  };
}

test("Contractor history parses only versioned quantity and review-stage data", async () => {
  const result = await loadContractorIpcClaimHistory("synthetic-session", dependencies(Response.json({ data: {
    items: [sample()], page: 1, pageSize: 50, hasNext: false, hasPrevious: false,
  } })), "44444444-4444-4444-8444-444444444444");

  assert.equal(result.status, "ready");
  assert.equal(result.items[0].stage, "re-certified");
  assert.equal(result.items[0].qsDecision.certifiedQuantity, "8.000000000");
  assert.equal(result.items[0].qsDecision.lines[0].measuredQuantity, "8.100000000");
  assert.equal(result.items[0].qsDecision.lines[0].reductionReason, "Measured completed work is lower than the submitted quantity.");
  assert.equal("paymentStatus" in result.items[0], false);
  assert.equal("amount" in result.items[0], false);
});

test("Contractor history rejects a reduced line without its reason", async () => {
  const item = sample();
  item.qsDecision.lines[0].reductionReason = null;
  const result = await loadContractorIpcClaimHistory("synthetic-session", dependencies(Response.json({ data: {
    items: [item], page: 1, pageSize: 50, hasNext: false, hasPrevious: false,
  } })), "44444444-4444-4444-8444-444444444444");

  assert.deepEqual(result, { status: "unavailable" });
});

test("Contractor history rejects line decisions that do not reconcile to exact claim totals", async () => {
  const item = sample();
  item.qsDecision.lines[0].claimedQuantity = "8.400000000";
  const result = await loadContractorIpcClaimHistory("synthetic-session", dependencies(Response.json({ data: {
    items: [item], page: 1, pageSize: 50, hasNext: false, hasPrevious: false,
  } })), "44444444-4444-4444-8444-444444444444");

  assert.deepEqual(result, { status: "unavailable" });
});

test("Contractor history rejects malformed, duplicate, or over-certified QS lines", async () => {
  const mutations = [
    (item) => { item.qsDecision.lines[0].claimLineId = "not-a-uuid"; },
    (item) => { item.qsDecision.lines.push({ ...item.qsDecision.lines[0] }); },
    (item) => { item.qsDecision.lines[0].certifiedQuantity = "8.600000000"; },
    (item) => { item.qsDecision.lines[0].measuredQuantity = "8.1.0"; },
  ];
  for (const mutate of mutations) {
    const item = sample();
    mutate(item);
    const result = await loadContractorIpcClaimHistory("synthetic-session", dependencies(Response.json({ data: {
      items: [item], page: 1, pageSize: 50, hasNext: false, hasPrevious: false,
    } })), "44444444-4444-4444-8444-444444444444");
    assert.deepEqual(result, { status: "unavailable" });
  }
});

test("Contractor history rejects a stage inconsistent with its linked decisions", async () => {
  const item = sample();
  item.stage = "submitted";
  const result = await loadContractorIpcClaimHistory("synthetic-session", dependencies(Response.json({ data: {
    items: [item], page: 1, pageSize: 50, hasNext: false, hasPrevious: false,
  } })), "44444444-4444-4444-8444-444444444444");

  assert.deepEqual(result, { status: "unavailable" });
});

test("Contractor history preserves an RE return and links the corrected IPC version", async () => {
  const parent = sample();
  parent.claimRef.businessVersion = 1;
  parent.stage = "returned-to-qs";
  parent.reCertification = null;
  parent.reReturn = {
    recordType: "ipc-re-return",
    recordId: "55555555-5555-4555-8555-555555555555",
    businessVersion: 1,
    comments: "Please reconcile the measured quantity with the submitted site record.",
    returnedAt: "2026-11-09T11:00:00Z",
  };
  const child = sample();
  child.claimRef = { recordType: "ipc-version", recordId: "66666666-6666-4666-8666-666666666666", businessVersion: 2 };
  child.revisionOf = parent.claimRef;
  child.reReturn = null;
  child.stage = "re-certified";
  parent.supersededBy = child.claimRef;
  const result = await loadContractorIpcClaimHistory("synthetic-session", dependencies(Response.json({ data: {
    items: [parent, child], page: 1, pageSize: 50, hasNext: false, hasPrevious: false,
  } })), "44444444-4444-4444-8444-444444444444");

  assert.equal(result.status, "ready");
  assert.equal(result.items[0].reReturn.comments, parent.reReturn.comments);
  assert.equal(result.items[1].revisionOf.recordId, parent.claimRef.recordId);
  assert.equal(result.items[1].revisionOf.businessVersion, 1);
  assert.equal(result.items[0].stage, "returned-to-qs");
  assert.equal(result.items[0].supersededBy.recordId, child.claimRef.recordId);
});

test("Contractor claim history remains scoped, private, and localized", async () => {
  const [api, repo, routeSource, panelSource, submitSource, localeSource, bffSource, contract, routeInventory] = await Promise.all([
    readFile(apiService, "utf8"),
    readFile(repository, "utf8"),
    readFile(route, "utf8"),
    readFile(panel, "utf8"),
    readFile(submitForm, "utf8"),
    readFile(locale, "utf8"),
    readFile(bff, "utf8"),
    readFile(openapi, "utf8"),
    readFile(inventory, "utf8"),
  ]);

  assert.match(api, /\$contract->awardedCompanyId !== \$account->company_id/);
  assert.match(api, /'contract\.read'/);
  assert.match(repo, /where\('claim\.contractor_company_id', \$companyId\)/);
  assert.match(repo, /qsLineDecisionsForContractorHistory/);
  assert.match(repo, /decision\.target_business_version/);
  assert.match(repo, /claim_line\.claim_id', '=', 'claim\.id/);
  assert.match(api, /'lines' => \$lineDecisionsByClaim\[\$claim->claim_id\] \?\? \[\]/);
  assert.match(repo, /->offset\(\$offset\)/);
  assert.match(repo, /->limit\(\$limit\)/);
  assert.match(routeSource, /Cache-Control.*private, no-store/);
  assert.match(panelSource, /payment-ipc-claims\/contractor-history\?page=\$\{requestedPage\}/);
  assert.match(panelSource, /dir=\{direction\}/);
  assert.match(panelSource, /item\.qsDecision\.lines\.map/);
  assert.match(panelSource, /line\.reductionReason/);
  assert.match(contract, /ContractorIpcQsLineDecision/);
  assert.match(panelSource, /copy\.next/);
  assert.match(panelSource, /copy\.previous/);
  assert.match(panelSource, /payment-ipc-claim-revision:select/);
  assert.match(panelSource, /item\.stage === "returned-to-qs" && !item\.supersededBy/);
  assert.match(submitSource, /payment-ipc-claim-revision:select/);
  assert.match(submitSource, /revisesClaimId: revisionOf\.claimId/);
  assert.match(submitSource, /payment-ipc-claim-history:refresh/);
  assert.match(panelSource, /payment-ipc-claim-history:refresh/);
  assert.match(localeSource, /claimHistory:\s*\{[\s\S]*?title: "Your quantity claims"/);
  assert.match(localeSource, /claimHistory:\s*\{[\s\S]*?title: "مطالبات الكميات الخاصة بشركتكم"/);
  assert.match(bffSource, /payment-ipc-claims\/contractor-history/);
  assert.match(contract, /listContractorOwnIpcClaimHistory/);
  assert.match(contract, /pageSize: \{ const: 50 \}/);
  assert.match(contract, /returned-to-qs/);
  assert.match(contract, /revisionOf:/);
  assert.match(contract, /reReturn:/);
  assert.match(contract, /supersededBy:/);
  assert.match(routeInventory, /payments\.ipc-claims\.return-to-qs/);
  assert.match(contract, /payment amounts, payment status, bank evidence/);
  assert.match(routeInventory, /payments\.ipc-claims\.contractor-history/);
});

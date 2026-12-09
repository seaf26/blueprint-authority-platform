import { accountingEntries } from "../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/payment-accounting.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const source = (path) => readFile(new URL(`../src/${path}`, import.meta.url), "utf8");

const pay = (ref, amountMinor, transferredAt, receiptReceivedAt = null) => ({
  transferReference: ref,
  amountMinor,
  currency: "EGP",
  transferredAt,
  verifiedAt: transferredAt.replace("T10", "T12"),
  receiptReceivedAt,
});

test("certificates and their verified payments become dated entries, oldest first, with each certificate's balance", () => {
  const rows = accountingEntries([
    {
      ipcId: "ipc-2",
      issuedAt: "2026-11-20T09:00:00Z",
      position: { approvedPayableMinor: 500000, currency: "EGP", installments: [] },
    },
    {
      ipcId: "ipc-1",
      issuedAt: "2026-10-01T09:00:00Z",
      position: {
        approvedPayableMinor: 1000000,
        currency: "EGP",
        // Out of order on purpose: entries follow the transfer date.
        installments: [
          pay("TRF-B", 400000, "2026-11-25T10:00:00Z", "2026-11-26T08:00:00Z"),
          pay("TRF-A", 600000, "2026-10-15T10:00:00Z"),
        ],
      },
    },
  ]);
  assert.deepEqual(
    rows.map((row) => [row.kind, row.ipcId, row.reference, row.payableMinor, row.paidMinor, row.balanceAfterMinor]),
    [
      ["certificate", "ipc-1", null, 1000000, null, 1000000],
      ["payment", "ipc-1", "TRF-A", null, 600000, 400000],
      ["certificate", "ipc-2", null, 500000, null, 500000],
      ["payment", "ipc-1", "TRF-B", null, 400000, 0],
    ],
  );
  assert.equal(rows[3].receiptAt, "2026-11-26T08:00:00Z");
  assert.equal(rows[1].verifiedAt, "2026-10-15T12:00:00Z");
});

test("an unknown approved amount gives no certificate entry and no balance; a certificate without a position is skipped", () => {
  const rows = accountingEntries([
    { ipcId: "ipc-x", issuedAt: "2026-10-01T09:00:00Z", position: null },
    {
      ipcId: "ipc-y",
      issuedAt: "2026-10-01T09:00:00Z",
      position: {
        approvedPayableMinor: null,
        currency: null,
        installments: [pay("TRF-C", 100, "2026-10-02T10:00:00Z")],
      },
    },
  ]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].kind, "payment");
  assert.equal(rows[0].balanceAfterMinor, null);
  assert.deepEqual(accountingEntries([]), []);
});

test("the accounting file is offered beside the ledger, recorded first under its own name, in both languages", async () => {
  const route = await source("app/api/projects/[projectId]/exports/[list]/route.ts");
  assert.match(route, /CONTRACT_LISTS: readonly ProjectList\[\] = \["payment-ledger", "payment-accounting"\]/);
  assert.match(route, /accountingEntries\(ledger\.certificates\)/, "same reader as the Payments page");
  const overview = await source(
    "app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/payments-overview.tsx",
  );
  assert.match(overview, /list="payment-accounting"/);
  assert.match(overview, /exports\/payment-accounting\?contract=\$\{encodeURIComponent\(contractId\)\}/);
  const locale = await source("lib/i18n/dashboard-locale.ts");
  assert.equal(locale.match(/"payments\.export\.payment-accounting": /g)?.length, 2);
  assert.equal(locale.match(/ {8}accountingCsv: \{\n/g)?.length, 2);
  assert.equal(locale.match(/ {8}accountingDownload: /g)?.length, 2);
  const activity = await source("app/(main)/dashboard/projects/[projectId]/activity/activity-log.mjs");
  assert.match(activity, /"payments\.export\.payment-accounting",/);
});

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { paymentFigures } from "../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/payment-figures.mjs";

const root = new URL("../src/", import.meta.url);
const source = (path) => readFile(new URL(path, root), "utf8");
const PAYMENTS = "app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/";
const position = (approved, paid, status, currency = "EGP") => ({
  paymentStatus: status,
  approvedPayableMinor: approved,
  verifiedPaidMinor: paid,
  balanceDueMinor: approved - paid,
  currency,
});
const approvedIpc = (ipcId, issuedAt, pos, dueDate) => ({ ipcId, issuedAt, paymentStatus: pos?.paymentStatus ?? "Unavailable", position: pos, dueDate });
const preview = (gross, retention, complete = true) => ({
  currency: "EGP",
  gross_minor: gross,
  retention_minor: retention,
  net_minor: gross - retention,
  complete,
  payment_due_date: "2027-01-10",
});

test("totals come from approved certificates; overdue needs a balance and a past due date", () => {
  const figures = paymentFigures({
    approved: [
      approvedIpc("a", "2026-12-04T08:25:26Z", position(12_000_000, 12_000_000, "Paid"), "2026-12-01"),
      approvedIpc("b", "2026-12-04T09:56:24Z", position(14_250_000, 0, "Unpaid"), "2027-01-03"),
      approvedIpc("c", "2026-11-01T09:00:00Z", position(5_000_000, 2_000_000, "PartiallyPaid"), "2026-12-01"),
    ],
    pending: [{ claimId: "p", reCertifiedAt: "2026-12-05T10:00:00Z", preview: preview(1_000_000, 50_000) }],
    today: "2026-12-06",
  });
  assert.equal(figures.currency, "EGP");
  assert.equal(figures.approvedMinor, 31_250_000);
  assert.equal(figures.paidMinor, 14_000_000);
  assert.equal(figures.balanceMinor, 17_250_000);
  assert.equal(figures.waitingNetMinor, 950_000);
  assert.equal(figures.overdueCount, 1, "the paid certificate past its due date is not overdue");
  assert.equal(figures.overdueMinor, 3_000_000);
  assert.deepEqual(figures.counts, { waiting: 1, unpaid: 1, partlyPaid: 1, paid: 1 });
  assert.deepEqual(figures.rows.map((row) => row.ipcId), ["b", "a", "c"], "newest first");
});

test("a total is unknown, not zero, when a part is missing or currencies differ", () => {
  const missing = paymentFigures({
    approved: [approvedIpc("a", "2026-12-04T08:00:00Z", null, null)],
    pending: [{ claimId: "p", reCertifiedAt: "2026-12-05T10:00:00Z", preview: preview(1_000_000, 50_000, false) }],
    today: "2026-12-06",
  });
  assert.equal(missing.approvedMinor, null);
  assert.equal(missing.waitingNetMinor, null);
  assert.equal(missing.rows[0].status, "Unavailable");

  const mixed = paymentFigures({
    approved: [
      approvedIpc("a", "2026-12-04T08:00:00Z", position(100, 0, "Unpaid", "EGP"), null),
      approvedIpc("b", "2026-12-04T09:00:00Z", position(100, 0, "Unpaid", "USD"), null),
    ],
    pending: [],
    today: "2026-12-06",
  });
  assert.equal(mixed.currency, null);
  assert.equal(mixed.approvedMinor, null);

  const empty = paymentFigures({ approved: [], pending: [], today: "2026-12-06" });
  assert.equal(empty.approvedMinor, 0);
  assert.equal(empty.waitingNetMinor, 0);
});

test("the Payments page shows the Owner overview from real records only", async () => {
  const [page, overview, history, locales] = await Promise.all([
    source(`${PAYMENTS}page.tsx`),
    source(`${PAYMENTS}payments-overview.tsx`),
    source(`${PAYMENTS}payment-ipc-status-history.tsx`),
    source("lib/i18n/dashboard-locale.ts"),
  ]);
  // Spec 363: a role that sees only the stage of a certificate gets no money overview.
  assert.match(page, /const overview = certificates && !certificates\.sees_amounts \? null : await ownerPaymentsOverview\(handle, contractId, timeZone, certificates\)/);
  assert.match(page, /if \(history\.status !== "ready" \|\| !history\.items\) return null/);
  assert.ok(page.indexOf("<PaymentsOverview") < page.indexOf("<PaymentWorkspaceTabs"), "the overview comes before the tabs");
  for (const marker of ["<StatStrip", "copy.rules.map", "figures.waiting", "figures.rows.map", "href={`#ipc-payment-"]) {
    assert.ok(overview.includes(marker), `${marker} is rendered`);
  }
  // The only exports are the real, logged ledger CSV (owner decision 2026-12-06) and the accounting file built from
  // the same reads (gap plan step 1, 9 Dec 2026); no other Stitch sample control.
  assert.doesNotMatch(overview.replaceAll("ExportCsvButton", ""), /MT103|SWIFT|Paymob|Dispute Ledger|Audit Bundle|Export|ZIP/);
  assert.equal(overview.match(/<ExportCsvButton/g)?.length, 2);
  assert.match(history, /id=\{`ipc-payment-\$\{item\.ipcVersionRef\.recordId\}`\}/);
  assert.match(locales, /title: "Paid means verified"/);
  assert.match(locales, /title: "المدفوع يعني الموثَّق"/);
});

test("payment certificate links open the History tab on the certificate, apart from QS claim cards", async () => {
  const { observePaymentHistoryHash } = await import(
    "../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/payment-history-hash-navigation.mjs"
  );
  const tabs = await source(`${PAYMENTS}payment-workspace-tabs.tsx`);
  assert.match(tabs, /ipc-\(\?:claim\|owner-dispute\|payment\)-/);
  let focused = null;
  const id = "ipc-payment-716a2ee9-a14f-44f3-80d6-9259bbe1ffec";
  const card = { focus: () => { focused = id; }, scrollIntoView: () => undefined };
  class Observer { observe() { return undefined; } disconnect() { return undefined; } }
  observePaymentHistoryHash(
    { location: { hash: `#${id}` }, MutationObserver: Observer },
    { body: {}, getElementById: (target) => (target === id ? card : null) },
  );
  assert.equal(focused, id);
});

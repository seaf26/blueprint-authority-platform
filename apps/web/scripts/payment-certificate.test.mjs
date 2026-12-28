import { certificateToDate } from "../src/lib/certificate-money.mjs";
import {
  amountOnly,
  certificateRows,
  percentText,
  stageBadge,
  stepsDone,
} from "../src/lib/payment-certificate-rows.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(`../src/${path}`, import.meta.url), "utf8");
const PAYMENTS = "app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/";
const EGP = 100;
const copy = {
  rateOf: "{rate} of {base}",
  bases: { work: "work", net: "net", afterRecovery: "after recovery", afterRetention: "after retention" },
  rows: {
    boq: "BOQ",
    boqHint: "q x r",
    variations: "Variations",
    work: "Work",
    recovery: "Recovery",
    recoveryDone: "Recovered",
    retention: "Retention",
    retentionDone: "Limit",
    retentionClosed: "Closed",
    net: "Net",
    vat: "VAT",
    toPay: "To pay",
  },
};
const rules = {
  retention_basis_points: 1000,
  advance_basis_points: 1000,
  recovery_basis_points: 1000,
  retention_limit_basis_points: 500,
  completion_release_basis_points: 5000,
  vat: { basis_points: 1000, after_recovery: false, after_retention: false },
  deductions: [{ name_en: "Example deduction", name_ar: "استقطاع", basis_points: 200, base: "work" }],
};

/** Certificate No. 4 of the accepted mock-up: EGP 3,000,000 of work and half of a EGP 1,000,000 variation. */
function example(changed = {}) {
  const own = { ...rules, ...changed };
  const at = (boq, variations) =>
    certificateToDate(own, {
      contractValueMinor: 40_000_000 * EGP,
      advancePaidMinor: 4_000_000 * EGP,
      boqMinor: boq * EGP,
      variationsMinor: variations * EGP,
    });
  const before = at(12_000_000, 0);
  const toDate = at(15_000_000, 500_000);
  const current = Object.fromEntries(
    Object.entries(toDate).map(([key, value]) => [
      key,
      Array.isArray(value) ? value.map((part, index) => part - before[key][index]) : value - before[key],
    ]),
  );
  return {
    certificate_number: 4,
    currency: "EGP",
    rules: own,
    contract_value_minor: 40_000_000 * EGP,
    advance_paid_minor: 4_000_000 * EGP,
    before,
    this_certificate: current,
    to_date: toDate,
  };
}
const byKey = (rows) => Object.fromEntries(rows.map((row) => [row.key, row]));

test("the certificate lines show the accepted example, and every line adds up to the amount to pay", () => {
  const rows = certificateRows(example(), "en", copy);
  assert.deepEqual(
    rows.map((row) => row.key),
    ["boq", "variations", "work", "recovery", "retention", "net", "vat", "deduction-0", "to-pay"],
  );
  const total = byKey(rows)["to-pay"];
  assert.deepEqual([total.before, total.current, total.toDate], [10_560_000 * EGP, 3_080_000 * EGP, 13_640_000 * EGP]);
  for (const column of ["before", "current", "toDate"]) {
    const sum = rows.filter((row) => row.kind === "line").reduce((all, row) => all + row[column], 0);
    assert.equal(sum, total[column], column);
  }
  assert.equal(byKey(rows).recovery.hint, "10% of work");
  assert.ok(byKey(rows).retention.current < 0, "an amount taken off is shown below zero");
});

test("lines the contract does not use are left out, and a reached limit says so", () => {
  const plain = certificateRows(
    example({
      advance_basis_points: 0,
      recovery_basis_points: 0,
      retention_basis_points: 0,
      vat: null,
      deductions: [],
    }),
    "en",
    copy,
  );
  assert.deepEqual(
    plain.map((row) => row.key),
    ["boq", "variations", "work", "to-pay"],
  );
  const limited = byKey(
    certificateRows(example({ retention_limit_basis_points: 300, recovery_basis_points: 3000 }), "en", copy),
  );
  assert.equal(limited.retention.hint, "Limit");
  assert.equal(limited.recovery.hint, "Recovered");
  assert.equal(
    byKey(
      certificateRows(
        example({ vat: { basis_points: 1000, after_recovery: true, after_retention: false } }),
        "en",
        copy,
      ),
    ).vat.hint,
    "10% of after recovery",
  );
  assert.ok(
    certificateRows(example(), "en", copy).every(
      (row) => ![row.before, row.current, row.toDate].some((value) => Object.is(value, -0)),
    ),
  );
});

test("what was taken back and held before the rules counts towards the advance and the limit", () => {
  const rows = (starting_figures) =>
    byKey(certificateRows({ ...example({ advance_basis_points: 0 }), starting_figures }, "en", copy));
  assert.equal(rows(undefined).recovery.hint, "10% of work");
  const start = { work_minor: 0, advance_paid_minor: 0 };
  const almost = rows({ ...start, advance_recovered_minor: 2_449_999 * EGP, retention_held_minor: 449_999 * EGP });
  assert.deepEqual([almost.recovery.hint, almost.retention.hint], ["10% of work", "10% of work"]);
  const reached = rows({ ...start, advance_recovered_minor: 2_450_000 * EGP, retention_held_minor: 450_000 * EGP });
  assert.deepEqual([reached.recovery.hint, reached.retention.hint], ["Recovered", "Limit"]);
});

test("amounts and rates follow the reader's language", () => {
  assert.equal(amountOnly(3_080_000 * EGP, "EGP", "en"), "3,080,000.00");
  assert.equal(amountOnly(-5, "EGP", "en"), "-0.05");
  assert.equal(amountOnly(undefined, "EGP", "en"), "—");
  assert.match(amountOnly(3_080_000 * EGP, "EGP", "ar"), /^٣٬٠٨٠٬٠٠٠٫٠٠$/);
  assert.equal(percentText(1250, "en"), "12.5%");
  assert.equal(byKey(certificateRows(example(), "ar", copy))["deduction-0"].label, "استقطاع");
});

test("every stage has a step and a status", () => {
  const stages = [
    "returned",
    "with-quantity-surveyor",
    "with-resident-engineer",
    "disputed",
    "with-owner",
    "amount-missing",
    "approved",
    "part-paid",
    "paid",
    "nothing-to-pay",
  ];
  assert.deepEqual(stages.map(stepsDone), [0, 1, 2, 2, 3, 3, 4, 4, 5, 5]);
  assert.ok(stages.every((stage) => ["pending", "in-review", "approved", "at-risk"].includes(stageBadge(stage))));
});

test("English and Arabic carry the same certificate wording and placeholders", async () => {
  const source = await read("lib/i18n/payment-certificate-copy.ts");
  const [english, arabic] = source.slice(source.indexOf("paymentCertificateCopy")).split(/^ {2}ar: \{$/m);
  const keys = (text) =>
    [...text.matchAll(/^\s+"?([\w-]+)"?:/gm)].map((match) => match[1]).filter((key) => key !== "en");
  const holes = (text) => [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();
  assert.deepEqual(keys(arabic), keys(english));
  assert.deepEqual(holes(arabic), holes(english));
});

test("the amount is approved only on the certificate, and money stays with the roles that may see it", async () => {
  const [page, queue, ledger, approval, route, print] = await Promise.all([
    read(`${PAYMENTS}page.tsx`),
    read(`${PAYMENTS}owner-ipc-instruction-queue.tsx`),
    read(`${PAYMENTS}payment-ledger.ts`),
    read(`${PAYMENTS}certificates/[claimId]/certificate-approval.tsx`),
    read("app/api/contracts/[contractId]/payment-certificates/[claimId]/approve/route.ts"),
    read(`${PAYMENTS}certificates/[claimId]/print/page.tsx`),
  ]);
  assert.match(page, /certificates && !certificates\.sees_amounts \? null : await ownerPaymentsOverview/);
  assert.match(queue, /\{certificatesPath \? \(/);
  assert.match(ledger, /!certificates\.data\.sees_amounts\) return \{ status: "inaccessible" \}/);
  assert.match(approval, /calculation_digest: digest/);
  assert.match(route, /commands:approve/);
  assert.match(print, /certificateRows\(calculation, locale, copy\)/);
});

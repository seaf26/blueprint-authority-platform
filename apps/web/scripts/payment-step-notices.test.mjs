import { paymentStepTasks } from "../src/app/(main)/dashboard/_home/payment-step-tasks.mjs";
import {
  isPaymentStepNotice,
  PAYMENT_STEP_NOTICES,
  paymentStepNoticeTarget,
} from "../src/lib/notifications/payment-step-notices.mjs";
import { loadProjectNotifications } from "../src/server/auth/dashboard-data.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const project = "00000000-0000-4000-8000-000000000001";
const contract = "00000000-0000-4000-8000-000000000002";
const record = "00000000-0000-4000-8000-000000000003";
const payments = `/dashboard/projects/${project}/contracts/${contract}/payments`;
const codes = Object.keys(PAYMENT_STEP_NOTICES);

/** The page the server sends for each code (spec 374). */
function pageOf(code) {
  if (code.startsWith("payment-rules-")) return `${payments}/rules`;
  if (code === "payment-variation-claim-to-approve") return `${payments}/certificates/${record}`;
  if (code.startsWith("payment-variation-claim-")) return `${payments}#variation-payment-${record}`;
  return `${payments}/advance#payment-${record}`;
}

test("every payment step notice has both languages, no figures, and the same words as the daily e-mail", async () => {
  assert.equal(codes.length, 16);
  const digest = await readFile(
    new URL("../../api/app/Modules/ProjectNotifications/Services/DailyDigests.php", import.meta.url),
    "utf8",
  );
  for (const code of codes) {
    const { en, ar } = PAYMENT_STEP_NOTICES[code];
    assert.match(en, /^[A-Z].*\.$/);
    assert.match(ar, /^[\u0600-\u06FF].*\.$/);
    assert.doesNotMatch(en + ar, /[0-9٠-٩]|EGP|جنيه/);
    assert.ok(digest.includes(`'${code}' => ['${en}', '${ar}'],`), code);
  }
});

test("a payment step notice opens only its own page of its own project", () => {
  for (const code of codes) {
    const targetPath = pageOf(code);
    assert.equal(paymentStepNoticeTarget({ code, targetPath }, project), targetPath, code);
    assert.equal(paymentStepNoticeTarget({ code, targetPath }, contract), null);
    assert.equal(
      paymentStepNoticeTarget({ code, targetPath: `${targetPath}?next=https://example.invalid` }, project),
      null,
    );
    assert.equal(paymentStepNoticeTarget({ code, targetPath: `https://example.invalid${targetPath}` }, project), null);
    assert.equal(paymentStepNoticeTarget({ code, targetPath: payments }, project), null);
  }
  const certificate = `${payments}#ipc-payment-${record}`;
  assert.equal(
    paymentStepNoticeTarget({ code: "payment-transfer-to-record", targetPath: certificate }, project),
    certificate,
  );
  assert.equal(paymentStepNoticeTarget({ code: "payment-approved", targetPath: certificate }, project), null);
  assert.equal(paymentStepNoticeTarget({ code: "toString", targetPath: `${payments}/rules` }, project), null);
  assert.equal(paymentStepNoticeTarget(null, project), null);
  assert.equal(isPaymentStepNotice("payment-ipc-re-certified"), false);
});

test("the project list accepts every payment step notice and the owner's decision on a claim", async () => {
  const items = [
    ...codes.map((code) => [code, pageOf(code)]),
    ["payment-ipc-owner-instruction-recorded", `${payments}#ipc-claim-${record}`],
  ].map(([code, targetPath], index) => ({
    id: `00000000-0000-4000-8000-0000000001${String(index).padStart(2, "0")}`,
    code,
    targetPath,
    readAt: null,
    occurredAt: "2026-12-29T10:00:00Z",
  }));
  const load = (list) =>
    loadProjectNotifications(
      "opaque-session",
      {
        getSessionCredentials: async () => ({
          access_token: "access",
          refresh_token: "refresh",
          access_token_expires_at: "2099-01-01T00:00:00Z",
        }),
        refreshTokens: async () => null,
        rotateSession: async () => false,
        requestNotifications: async () => Response.json({ data: { projectId: project, items: list } }),
      },
      project,
    );
  assert.deepEqual(await load(items), { status: "ready", items });
  assert.equal((await load([{ ...items[0], code: "payment-step-unknown" }])).status, "unavailable");
});

test("the notice cards exist on the pages the notices open", async () => {
  const folder = "../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments";
  const [block, page, work, tabs, bell, panel, bff] = await Promise.all(
    [
      `${folder}/advance/payment-block.tsx`,
      `${folder}/advance/page.tsx`,
      `${folder}/variation-work.tsx`,
      `${folder}/payment-workspace-tabs.tsx`,
      "../src/lib/notifications/bell-copy.ts",
      "../src/app/(main)/dashboard/projects/[projectId]/project-notifications-panel.tsx",
      "../src/server/auth/bff.ts",
    ].map((path) => readFile(new URL(path, import.meta.url), "utf8")),
  );
  assert.match(block, /id=\{`payment-\$\{payment\.id\}`\}/);
  assert.match(page, /<PaymentHistoryHashResolver \/>/);
  assert.match(work, /id=\{view === "all" \? `variation-payment-\$\{item\.variation_order_id\}` : undefined\}/);
  assert.match(tabs, /#variation-\(\?:order\|payment\)-/);
  assert.match(bell, /\.\.\.PAYMENT_STEP_NOTICES/);
  assert.match(panel, /PAYMENT_STEP_NOTICES\[notice\.code\]\[locale === "ar" \? "ar" : "en"\]/);
  assert.match(bff, /const paymentStepTargetPath = paymentStepNoticeTarget\(item, projectId\);/);
});

test("Home lists only the payment steps the API says this person may do now", () => {
  const payment = (id, extra) => ({
    id,
    status: "approved",
    approved_at: "a",
    can_record_transfer: false,
    transfers: [],
    ...extra,
  });
  const claim = (id, extra) => ({
    claim_id: id,
    stage: "with-owner",
    can_check: false,
    can_certify: false,
    can_approve: false,
    ...extra,
  });
  const rows = paymentStepTasks({
    rules: { can_answer: true, proposal: { id: "p1" } },
    variations: {
      items: [
        { variation_order_id: "v1", can_claim: false, claim: claim("c1", { can_check: true }) },
        { variation_order_id: "v2", can_claim: false, claim: claim("c2", { can_certify: true }) },
        { variation_order_id: "v3", can_claim: false, claim: claim("c3", { can_approve: true }) },
        { variation_order_id: "v4", can_claim: true, claim: claim("c4", { stage: "returned" }) },
        { variation_order_id: "v5", can_claim: false, claim: claim("c5", { stage: "returned" }) },
        { variation_order_id: "v6", can_claim: true, claim: null },
        { variation_order_id: "v7", can_claim: false, claim: claim("c7", {}) },
      ],
    },
    payments: {
      advance: { can_approve: false, payment: payment("a1", { can_record_transfer: true, status: "part-paid" }) },
      retention: { completion: { can_approve: true, payment: null }, rest: { can_approve: false, payment: null } },
      settlements: [
        payment("s1", { can_record_transfer: true, status: "paid" }),
        payment("s2", {
          transfers: [
            { id: "t1", transferred_at: "t", can_confirm_receipt: true },
            { id: "t2", can_confirm_receipt: false },
          ],
        }),
      ],
    },
  });
  assert.deepEqual(
    rows.map((row) => [row.kind, row.id, row.path]),
    [
      ["rules", "p1", "/payments/rules"],
      ["variationCheck", "c1", "/payments#variation-payment-v1"],
      ["variationCertify", "c2", "/payments#variation-payment-v2"],
      ["variationApprove", "c3", "/payments/certificates/c3"],
      ["variationReturned", "c4", "/payments#variation-payment-v4"],
      ["approveRetention", "completion", "/payments/advance"],
      ["recordPayment", "a1", "/payments/advance#payment-a1"],
      ["receipt", "t1", "/payments/advance#payment-s2"],
    ],
  );
  assert.deepEqual(paymentStepTasks({ payments: null, variations: null, rules: null }), []);
  assert.deepEqual(
    paymentStepTasks({
      payments: { has_payment_rules: false },
      variations: { items: [] },
      rules: { sees_rules: false },
    }),
    [],
  );
});

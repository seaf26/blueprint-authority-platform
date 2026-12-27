import { advanceBadge, percent, transferTime } from "../src/lib/contract-payments.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("a typed transfer time is sent with the typist's offset", () => {
  assert.equal(transferTime("2026-12-27T10:30", 120), "2026-12-27T10:30:00+02:00");
  assert.equal(transferTime("2026-12-27T10:30:15", -330), "2026-12-27T10:30:00-05:30");
  assert.match(transferTime("2026-12-27T10:30"), /^2026-12-27T10:30:00[+-]\d{2}:\d{2}$/);
  assert.equal(transferTime(""), null);
  assert.equal(transferTime("27/12/2026"), null);
});

test("rates and stages read in the app's words", () => {
  assert.equal(percent(1000, "en"), "10%");
  assert.equal(percent(250, "en"), "2.5%");
  assert.deepEqual(["waiting-approval", "approved", "part-paid", "paid", "not-needed"].map(advanceBadge), [
    "pending",
    "pending",
    "in-review",
    "approved",
    "approved",
  ]);
});

test("every proxy sends only the fields the API takes, and the upload keeps its command", () => {
  const base = "src/app/api/contracts/[contractId]/contract-payments";
  for (const [path, upstream] of [
    ["advance", "contract-payments/advance/commands:approve"],
    ["retention", "contract-payments/retention/commands:approve"],
    ["settlements", "contract-payments/settlements/commands:approve"],
    ["[paymentId]/transfers", "contract-payments/${paymentId}/transfers"],
    ["transfers/[transferId]/confirm-receipt", "contract-payments/transfers/${transferId}/commands:confirm-receipt"],
  ]) {
    const source = read(`${base}/${path}/route.ts`);
    assert.ok(source.includes(upstream), path);
    assert.ok(source.includes("sessionCommand("), path);
  }
  assert.match(read(`${base}/files/route.ts`), /headers: \{ "Idempotency-Key": commandId/);
  assert.match(
    read("src/server/onboarding/route-helpers.ts"),
    /onboardingSessionMultipart\(handle, path, outgoing, options\.headers\)/,
  );
  assert.match(read(`${base}/files/[fileVersionId]/content/route.ts`), /onboardingSessionDownload\(/);
});

test("the page offers each step only when the server says this reader may take it", () => {
  const folder = "src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/advance";
  const page = read(`${folder}/page.tsx`);
  const block = read(`${folder}/payment-block.tsx`);
  assert.match(page, /advance\.can_approve && due && currency/);
  assert.match(page, /data\.can_settle && currency/);
  assert.match(read(`${folder}/retention-returns.tsx`), /part\.can_approve && part\.due && currency/);
  assert.match(block, /payment\.can_record_transfer && left !== null/);
  assert.match(block, /transfer\.can_confirm_receipt/);
});

test("a part of the retention that needs nobody is not shown as waiting", () => {
  assert.deepEqual(["blocked", "waiting-approval", "with-rest", "nothing-held"].map(advanceBadge), [
    "pending",
    "pending",
    "approved",
    "approved",
  ]);
});

test("what is missing links to the page that fixes it, and the completion tab links to the retention", () => {
  const payments = "src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments";
  assert.match(read(`${payments}/advance/page.tsx`), /completionHref=\{`\$\{contractPath\}\/completion`\}/);
  assert.match(read(`${payments}/page.tsx`), /payments\/advance#retention/);
});

test("English and Arabic say the same things", () => {
  const source = read("src/lib/i18n/contract-payment-copy.ts");
  const keys = (block) => [...block.matchAll(/^ {4,6}"?([\w-]+)"?:/gm)].map((match) => match[1]);
  const [english, arabic] = [
    source.slice(source.indexOf("\n  en: {"), source.indexOf("\n  ar: {")),
    source.slice(source.indexOf("\n  ar: {")),
  ];
  assert.ok(keys(english).length > 90);
  assert.deepEqual(keys(arabic), keys(english));
});

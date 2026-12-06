import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { subscriptionPeriodProgress } from "../src/app/(main)/dashboard/billing/subscription-period.mjs";

const page = new URL("../src/app/(main)/dashboard/billing/page.tsx", import.meta.url);
const locale = new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url);
const apiRoutes = new URL("../../api/routes/api.php", import.meta.url);

test("period progress counts whole days from the recorded dates only", () => {
  const progress = subscriptionPeriodProgress({
    startsAt: "2026-12-01T23:59:02Z",
    endsAt: "2027-12-01T21:59:59Z",
    now: "2026-12-06T12:00:00Z",
  });
  assert.equal(progress.totalDays, 365);
  assert.equal(progress.elapsedDays, 4);
  assert.equal(progress.remainingDays, 361, "the last partial day still counts as a day left");
  assert.equal(progress.percentElapsed, 1);
  assert.equal(progress.started, true);
  assert.equal(progress.ended, false);

  const ended = subscriptionPeriodProgress({ startsAt: "2026-01-01T00:00:00Z", endsAt: "2026-02-01T00:00:00Z", now: "2026-03-01T00:00:00Z" });
  assert.deepEqual([ended.remainingDays, ended.percentElapsed, ended.ended], [0, 100, true]);

  const early = subscriptionPeriodProgress({ startsAt: "2027-01-01T00:00:00Z", endsAt: "2027-02-01T00:00:00Z", now: "2026-12-06T00:00:00Z" });
  assert.deepEqual([early.elapsedDays, early.remainingDays, early.started], [0, 31, false]);

  assert.equal(subscriptionPeriodProgress({ startsAt: "bad", endsAt: "2027-02-01T00:00:00Z", now: Date.now() }), null);
  assert.equal(subscriptionPeriodProgress({ startsAt: "2027-02-01T00:00:00Z", endsAt: "2027-01-01T00:00:00Z", now: Date.now() }), null);
});

test("the subscription page follows Stitch W-07 with real records and no payment gateway", async () => {
  const source = await readFile(page, "utf8");
  for (const marker of ["<WorkspaceHeader", "copy.separateBody", "<StatCards", 'role="progressbar"', "copy.rules.map", "copy.stops.map", "copy.keeps.map", "copy.graceNote"]) {
    assert.ok(source.includes(marker), `${marker} is rendered`);
  }
  assert.match(source, /subscriptionPeriodProgress\(\{ startsAt: period\.startsAt, endsAt: period\.endsAt, now: Date\.now\(\) \}\)/);
  assert.doesNotMatch(source, /Paymob|HMAC|webhook|Sync Gateway|Renewal|seat|Simulat|ZIP/i);
});

test("the lapse lists match the API: Contract, Site and Payments changes are gated; Tender and Design are not", async () => {
  const routes = await readFile(apiRoutes, "utf8");
  const statements = routes.split(/(?=Route::(?:get|post|put|patch|delete)\()/);
  const gated = statements.filter((statement) => statement.includes("RequireCompanyMutationEntitlement::class"));
  assert.ok(gated.length > 50, "the entitlement check guards the Contract, Site and Payments commands");
  for (const statement of gated) {
    assert.match(statement, /^Route::(?:post|put|patch|delete)\(/, "only changes are gated, never reads");
    const name = statement.match(/->name\('([^']+)'\)/)?.[1] ?? "";
    assert.match(name, /^(?:contracts|site|payments)\./, `${name} is a Contract, Site or Payments command`);
  }
  const names = gated.map((statement) => statement.match(/->name\('([^']+)'\)/)?.[1] ?? "");
  for (const area of ["contracts.signatures", "contracts.site-handovers", "contracts.execution-appointments", "site.inspections", "site.ncrs", "site.rfis", "payments.ipc-claims", "payments.variation-orders", "contracts.completion"]) {
    assert.ok(names.some((name) => name.startsWith(area)), `${area} is gated`);
  }

  const copy = await readFile(locale, "utf8");
  for (const text of [
    'area: "Contract"', 'area: "Site"', 'area: "Payments"', "Tender work, including bidding",
    'area: "العقد"', 'area: "الموقع"', 'area: "المدفوعات"', "أعمال المناقصات، بما فيها تقديم العطاءات",
    'title: "Tender and Design stay open"', 'title: "المناقصات والتصميم مفتوحة دائمًا"',
  ]) {
    assert.ok(copy.includes(text), text);
  }
});

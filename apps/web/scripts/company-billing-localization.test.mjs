import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const page = new URL("../src/app/(main)/dashboard/billing/page.tsx", import.meta.url);
const locale = new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url);

test("Company Billing copy covers English and Arabic with matching interval and status values", async () => {
  const source = await readFile(locale, "utf8");
  const keys = [
    "title", "description", "acceptedVersion", "subscriptionState", "price", "minorUnits", "interval",
    "intervalUnits", "accepted", "planTerms", "currentPeriod", "periodDescription", "noPeriod",
    "operationalAccess", "accessStates", "accessAllowed", "accessRecovery", "accessUnavailable", "accessScopeNote", "readOnly",
    "states", "deniedTitle", "deniedDescription", "inaccessibleTitle", "inaccessibleDescription",
    "unavailableTitle", "unavailableDescription",
  ];
  const englishStart = source.indexOf("    companyBilling: {");
  const englishEnd = source.indexOf("    workspace: {", englishStart);
  const arabicStart = source.indexOf("    companyBilling: {", englishEnd);
  const arabicEnd = source.indexOf("    workspace: {", arabicStart);
  assert.ok(englishStart >= 0 && englishEnd > englishStart && arabicStart > englishEnd && arabicEnd > arabicStart);
  const english = source.slice(englishStart, englishEnd);
  const arabic = source.slice(arabicStart, arabicEnd);

  for (const key of keys) {
    assert.match(english, new RegExp(`\\b${key}:`), `English billing copy is missing ${key}`);
    assert.match(arabic, new RegExp(`\\b${key}:`), `Arabic billing copy is missing ${key}`);
  }
  for (const value of ["active", "pending", "verified", "expired", "cancelled"]) {
    assert.match(english, new RegExp(`${value}:`));
    assert.match(arabic, new RegExp(`${value}:`));
  }
  for (const value of ["unentitled", "not-started", "grace"]) {
    assert.match(english, new RegExp(`${value}:`));
    assert.match(arabic, new RegExp(`${value}:`));
  }
  for (const unit of ["day", "week", "month", "year"]) {
    assert.match(english, new RegExp(`${unit}: \\{ one:`));
    assert.match(arabic, new RegExp(`${unit}: \\{ one:`));
  }
});

test("Company Billing page follows locale, preserves the existing read-only API values, and isolates bidi data", async () => {
  const source = await readFile(page, "utf8");

  assert.match(source, /resolveDashboardLocale\(cookieStore\.get\("ba_locale"\)\?\.value\)/);
  assert.match(source, /<div lang=\{locale\} dir=\{locale === "ar" \? "rtl" : "ltr"\}/);
  assert.match(source, /new Intl\.DateTimeFormat\(locale === "ar" \? "ar-EG" : "en-GB"/);
  assert.match(source, /timeZone: "UTC"/);
  assert.match(source, /year: "numeric"/);
  assert.match(source, /month: "short"/);
  assert.match(source, /day: "numeric"/);
  assert.match(source, /hour: "2-digit"/);
  assert.match(source, /minute: "2-digit"/);
  assert.match(source, /timeZoneName: "short"/);
  assert.match(source, /companySubscription\(handle\)/);
  assert.match(source, /result\.subscription\.acceptedPlan\.amountMinor/);
  assert.match(source, /result\.subscription\.acceptedPlan\.currency/);
  assert.match(source, /result\.subscription\.acceptedPlan\.entitlements/);
  assert.match(source, /result\.subscription\.mutationAccess\.allowsContractSiteMutation/);
  assert.match(source, /result\.subscription\.mutationAccess\.status === "grace"/);
  assert.match(source, /dateLabel\(result\.subscription\.mutationAccess\.accessUntil, locale\)/);
  assert.match(source, /<bdi dir="auto">/);
  assert.match(source, /copy\.readOnly/);
  assert.doesNotMatch(source, /checkout\(|createCheckout|paymentProvider/);
});

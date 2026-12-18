import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const src = new URL("../src/", import.meta.url);
const read = (path) => readFileSync(new URL(path, src), "utf8");
const page = read("app/(main)/dashboard/tenders/[tenderId]/status/page.tsx");
const hub = read("app/(main)/dashboard/tenders/[tenderId]/status/owner-tender-hub.tsx");
const apiRoute = read("app/api/tenders/[tenderId]/status/route.ts");
const data = read("server/auth/dashboard-data.mjs");
const bff = read("server/auth/bff.ts");
const locale = read("lib/i18n/dashboard-locale.ts");

test("Tender status workspace is localized, role-shaped, and supports RTL locale formatting", () => {
  assert.equal((locale.match(/tenderStatus:\s*\{/g) ?? []).length, 2);
  assert.match(locale, /title:\s*"Tender status"/);
  assert.match(locale, /title:\s*"حالة المناقصة"/);
  assert.match(locale, /tenderId:\s*"Tender ID"/);
  assert.match(locale, /tenderId:\s*"معرّف المناقصة"/);
  assert.match(locale, /currentPackageVersion:\s*"Current issued package version"/);
  assert.match(locale, /currentPackageVersion:\s*"إصدار حزمة المناقصة الصادرة حاليًا"/);
  assert.match(page, /lang=\{locale\} dir=\{locale === "ar" \? "rtl" : "ltr"\}/);
  assert.match(page, /import \{ formatProjectDateTime \} from "@\/lib\/i18n\/project-date"/);
  assert.match(page, /formatProjectDateTime\(workspace\.bidDeadline, locale, timeZone\)/);
  assert.match(page, /new Intl\.NumberFormat\(locale === "ar" \? "ar-EG" : "en-GB"\)/);
  assert.match(page, /workspace\.audience === "owner"/);
  assert.match(page, /workspace\.registration === "registered" \? copy\.registeredValue : copy\.noRegistration/);
  assert.match(page, /copy\.currentPackageVersion[\s\S]*?formatNumber\(workspace\.packageBusinessVersion, locale\)/);
  assert.match(page, /formatProjectDateTime\(workspace\.bidDeadline, locale, timeZone\)/);
  assert.match(page, /workspace\.bidStatus === "no-bid" \? copy\.noBid : copy\.notSubmitted/);
  assert.match(locale, /notSubmitted: "Not submitted yet"/);
  assert.match(locale, /notSubmitted: "لم يتم التقديم بعد"/);
  assert.match(locale, /noPendingItems: "No clarifications or addendum acknowledgements are waiting\."/);
  assert.match(locale, /noPendingItems: "لا توجد استفسارات أو إقرارات ملاحق بانتظار الإجراء\."/);
  // Owner view (option B, 18 Dec 2026): pending items sit in the hub's "Questions and addenda" tab.
  assert.match(hub, /status\.pendingItems\.length > 0 \? \([\s\S]*?status\.pendingItems\.map\([\s\S]*?statusCopy\.noPendingItems/);
  assert.match(hub, /statusCopy\.accountablePartyValues\[item\.accountableParty\]/);
  assert.match(locale, /accountablePartyValues: \{ "Design\.ProjectDirector": "Design Project Director", Contractor: "Contractor" \}/);
  assert.match(locale, /accountablePartyValues: \{ "Design\.ProjectDirector": "مدير المشروع في التصميم", Contractor: "المقاول" \}/);
  assert.match(page, /mySealedTenderBid\(handle, tenderId\)/);
  assert.match(page, /ownBid\.bid\.receipt\.serverReceivedAt/);
  assert.match(locale, /receiptTime: "Server receipt time"/);
  assert.match(locale, /receiptTime: "وقت استلام العرض من الخادم"/);
  assert.match(page, /\{copy\.tenderId\}: <bdi dir="ltr">\{workspace\.packageId\}<\/bdi>/);
});

test("status BFF uses the current session and a strict closed response parser", () => {
  assert.match(bff, /export async function tenderStatus\(handle: string, tenderId: string\)/);
  assert.match(bff, /\/api\/v1\/tenders\/\$\{encodeURIComponent\(id\)\}\/status/);
  assert.match(data, /function parseTenderStatus\(body, tenderId\)/);
  assert.match(data, /"bidDeadline"/);
  assert.match(data, /function parseTenderStatus\(body, tenderId\)/);
  assert.match(data, /hasExactKeys\(item,\s*\[[\s\S]*?"audience"[\s\S]*?"packageId"[\s\S]*?"projectId"[\s\S]*?"packageBusinessVersion"[\s\S]*?"pendingItems"[\s\S]*?\]\)/);
  assert.match(data, /!\["draft", "published", "closed"\]\.includes\(item\.stage\)/);
  assert.match(data, /\["none", "Pass", "Fail", "not-current"\]\.includes\(item\.qualification\)/);
  assert.match(data, /!\["Design\.ProjectDirector", "Contractor"\]\.includes\(pending\.accountableParty\)/);
  assert.doesNotMatch(data, /accountableParty: pending\.accountableParty\.trim\(\)/);
  assert.match(data, /\["submitted", "not-submitted", "no-bid"\]\.includes\(item\.bidStatus\)/);
  assert.match(apiRoute, /Cache-Control.*private, no-store/);
  assert.match(apiRoute, /readCookie\(request\.headers\.get\("cookie"\), SESSION_COOKIE\)/);
  assert.doesNotMatch(page, /financialFileVersionId|decryptedAmount|bidLines|storageKey/);
});

test("Tender status links are present for registered contractors and Owner opening workspaces", () => {
  const registrations = read("app/(main)/dashboard/tenders/page.tsx");
  const browse = read("app/(main)/dashboard/tenders/browse/page.tsx");
  const openings = read("app/(main)/dashboard/tenders/openings/page.tsx");
  for (const source of [registrations, browse]) assert.match(source, /\/status/);
  assert.match(browse, /tenderStatus\.title/);
  // Owner request 18 Dec 2026: My tenders shows the status on the card, with an "All details" link.
  assert.match(registrations, /myTendersStatusCopy/);
  assert.match(openings, /\/opening/);
  assert.match(openings, /copy\.open/);
});

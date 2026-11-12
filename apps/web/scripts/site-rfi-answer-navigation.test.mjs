import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("RFI answer notification fragments resolve to their matching Contractor history item", async () => {
  const [history, inspectionForm, responseQueue, routingQueue, locale] = await Promise.all([
    readFile(new URL("../src/app/(main)/dashboard/site/site-rfi-history.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/app/(main)/dashboard/site/site-inspection-request-form.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/app/(main)/dashboard/site/site-rfi-response-queue.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/app/(main)/dashboard/site/site-rfi-routing-queue.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url), "utf8"),
  ]);

  assert.match(history, /<details key=\{item\.id\} id=\{`site-rfi-\$\{item\.id\}`\}/);
  assert.match(history, /<p dir="auto" className="mt-3 text-sm whitespace-pre-wrap">\{item\.question\}<\/p>/);
  assert.match(history, /<p dir="auto" className="mt-2 text-sm whitespace-pre-wrap">\{item\.answer\.text\}<\/p>/);
  assert.match(responseQueue, /<p dir="auto" className="text-muted-foreground mt-2 text-sm whitespace-pre-wrap">\{item\.question\}<\/p>/);
  assert.match(routingQueue, /<p dir="auto" className="text-muted-foreground mt-2 text-sm whitespace-pre-wrap">\{item\.question\}<\/p>/);
  assert.match(history, /reinspectionStatus/);
  assert.match(history, /followUpInspectionRef/);
  assert.match(history, /rfiAnswerId=/);
  assert.match(inspectionForm, /rfiAnswerId/);
  assert.match(inspectionForm, /requiresReinspection/);
  assert.match(inspectionForm, /site-inspections\/follow-up/);
  assert.match(responseQueue, /SiteRfiResponseQueue\(\{ locale/);
  assert.match(responseQueue, /dashboardMessages\[locale\]\.siteInspection\.reinspection/);
  assert.match(responseQueue, /reinspectionCopy\.consultantChoice/);
  for (const label of [
    "Reinspection required",
    "إعادة الفحص مطلوبة",
    "Request submitted",
    "تم تقديم طلب الفحص",
    "A linked inspection request was submitted. Its inspection outcome is recorded separately.",
    "تم تقديم طلب فحص مرتبط. تُسجَّل نتيجة الفحص بشكل منفصل.",
  ]) {
    assert.match(locale, new RegExp(label));
  }
});

test("RFI history and response panels localize copy and dates for English and Arabic", async () => {
  const [history, responseQueue, locale] = await Promise.all([
    readFile(new URL("../src/app/(main)/dashboard/site/site-rfi-history.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/app/(main)/dashboard/site/site-rfi-response-queue.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url), "utf8"),
  ]);

  assert.match(history, /dashboardMessages\[locale\]\.siteInspection\.rfiHistory/);
  assert.match(history, /formatProjectDateTime\(item\.submittedAt, locale, timeZone\)/);
  assert.match(history, /formatProjectDateTime\(item\.answer\.issuedAt, locale, timeZone\)/);
  assert.match(history, /historyCopy\.stateLabels\[item\.state\]/);
  assert.match(responseQueue, /dashboardMessages\[locale\]\.siteInspection\.rfiResponse/);
  assert.match(responseQueue, /responseCopy\.answerButtonLabels/);
  const responseCopyBlock = (localeKey) => {
    const match = locale.match(
      new RegExp(
        `\\n\\s*${localeKey}: \\{[\\s\\S]*?\\n\\s*rfiResponse: \\{([\\s\\S]*?)\\n\\s*\\},\\n\\s*inspectionEvidence:`,
      ),
    );
    assert.ok(match, `missing ${localeKey}.siteInspection.rfiResponse dictionary`);
    return match[1];
  };
  const englishResponseCopy = responseCopyBlock("en");
  const arabicResponseCopy = responseCopyBlock("ar");
  for (const [key, english, arabic] of [
    ["pendingRetry", "Retry preserves the same answer request.", "تحافظ إعادة المحاولة على طلب الإجابة نفسه."],
    [
      "notConfirmed",
      "The answer was not confirmed. Retry with the same text to keep the request safe.",
      "لم يتم تأكيد الإجابة. أعد المحاولة بالنص نفسه للحفاظ على الطلب.",
    ],
    [
      "interrupted",
      "The connection was interrupted. Retry with the same text to keep the request safe.",
      "انقطع الاتصال. أعد المحاولة بالنص نفسه للحفاظ على الطلب.",
    ],
  ]) {
    assert.ok(englishResponseCopy.includes(`${key}: "${english}"`), `missing English ${key} RFI response copy`);
    assert.ok(arabicResponseCopy.includes(`${key}: "${arabic}"`), `missing Arabic ${key} RFI response copy`);
  }
  for (const label of [
    "My Site questions",
    "أسئلتي بالموقع",
    "Waiting to be routed",
    "بانتظار التوجيه",
    "Questions for Design review",
    "أسئلة بانتظار مراجعة التصميم",
    "Write an answer before issuing it.",
    "اكتب الإجابة قبل إصدارها.",
  ]) {
    assert.ok(locale.includes(label), `missing localized RFI copy: ${label}`);
  }
});

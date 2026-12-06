import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const root = new URL("../src/", import.meta.url);
const localeSource = readFileSync(new URL("lib/i18n/dashboard-locale.ts", root), "utf8");
const pageSource = readFileSync(
  new URL("app/(main)/dashboard/tenders/[tenderId]/opening/page.tsx", root),
  "utf8",
);
const loadingSource = readFileSync(
  new URL("app/(main)/dashboard/tenders/[tenderId]/opening/loading.tsx", root),
  "utf8",
);
const configurationSource = readFileSync(
  new URL("app/(main)/dashboard/tenders/[tenderId]/opening/tender-opening-configuration.tsx", root),
  "utf8",
);
const actionsSource = readFileSync(
  new URL("app/(main)/dashboard/tenders/[tenderId]/opening/tender-opening-actions.tsx", root),
  "utf8",
);

test("Tender opening workspace has English and Arabic labels for readiness and actions", () => {
  assert.match(localeSource, /tenderOpeningWorkspace:\s*\{[\s\S]*?financial-envelope-protection-unvalidated/);
  assert.match(localeSource, /title:\s*"Tender opening readiness"/);
  assert.match(localeSource, /title:\s*"جاهزية فتح المناقصة"/);
  assert.match(localeSource, /metadataTitle:\s*"Tender opening readiness \| Blueprint Authority"/);
  assert.match(localeSource, /metadataTitle:\s*"جاهزية فتح المناقصة \| Blueprint Authority"/);
  assert.match(localeSource, /loading: "Loading Tender opening readiness…"/);
  assert.match(localeSource, /loading: "جارٍ تحميل جاهزية فتح المناقصة…"/);
  assert.match(localeSource, /financial-envelope-protection-unvalidated["']?:\s*\n\s*"لم يتم التحقق من حماية الظرف المالي/);
  assert.match(localeSource, /actions:\s*\{[\s\S]*?checkIn:/);
  assert.match(localeSource, /checkInOpensAt: "Your check-in becomes available at the scheduled opening time\."/);
  assert.match(localeSource, /checkInOpensAt: "يتاح لك تسجيل الحضور عند حلول موعد الفتح المحدد\."/);
  for (const text of ["committee-configuration-missing", "attendance-threshold-not-met", "financial-envelope-protection-unvalidated"]) {
    assert.ok(localeSource.includes(text));
  }
});

test("opening workspace has an accessible localized loading state", () => {
  assert.match(loadingSource, /resolveDashboardLocale\(\(await cookies\(\)\)\.get\("ba_locale"\)/);
  assert.match(loadingSource, /lang=\{locale\} dir=\{locale === "ar" \? "rtl" : "ltr"\}/);
  assert.match(loadingSource, /aria-busy="true"/);
  assert.match(loadingSource, /<CardDescription>\{copy\.loading\}<\/CardDescription>/);
});

test("opening page uses the localized readiness title and keeps official opening unavailable", () => {
  assert.match(pageSource, /return \{ title: dashboardMessages\[locale\]\.tenderOpeningWorkspace\.metadataTitle \};/);
  assert.match(pageSource, /<PageHeader locale=\{projectLocale\} title=\{copy\.title\} description=\{copy\.description\} \/>/);
  assert.match(pageSource, /<CardTitle>\{copy\.officialUnavailable\}<\/CardTitle>/);
  assert.match(pageSource, /<CardDescription>\{copy\.officialUnavailableDescription\}<\/CardDescription>/);
  assert.match(pageSource, /evaluation\/configure/);
  assert.match(pageSource, /copy\.evaluationSetupLink/);
  assert.match(localeSource, /evaluationSetupLink: "Configure technical evaluation"/);
  assert.match(localeSource, /evaluationSetupLink: "إعداد التقييم الفني"/);
});

test("workspace sets locale direction and uses explicit local date and number formats", () => {
  assert.match(pageSource, /resolveDashboardLocale\(cookieStore\.get\("ba_locale"\)/);
  assert.match(pageSource, /lang=\{locale\} dir=\{locale === "ar" \? "rtl" : "ltr"\}/);
  assert.match(pageSource, /formatProjectDateTime\(workspace\.configuration\.openingAt, projectLocale, projectTimeZone\)/);
  assert.match(pageSource, /new Intl\.NumberFormat\(locale === "ar" \? "ar-EG" : "en-GB"\)/);
  assert.match(pageSource, /<p className="font-medium" dir="auto">\{member\.label\}<\/p>/);
});

test("localized components retain attendance and configuration request guards", () => {
  for (const source of [configurationSource, actionsSource]) {
    assert.match(source, /if \(!cookie\) return null;/);
    assert.match(source, /try \{\s*return decodeURIComponent\(cookie\.slice\("blueprint-csrf="\.length\)\);\s*\} catch \{\s*return null;\s*\}/);
  }
  assert.match(configurationSource, /"X-CSRF-Token": csrf/);
  assert.match(configurationSource, /"Idempotency-Key": commandId/);
  assert.match(configurationSource, /expectedVersion,/);
  assert.match(configurationSource, /memberAccountIds: \[\.\.\.memberIds\]\.sort\(\)/);
  assert.match(configurationSource, /openingAt: openingAtIso/);
  assert.match(configurationSource, /projectDateTimeInputToIso\(openingAt, timeZone\)/);
  assert.match(configurationSource, /useUnsavedDashboardNavigation\(copy\.leaveUnsavedConfirm\)/);
  assert.match(configurationSource, /tenderOpeningConfigurationFingerprint/);
  assert.match(configurationSource, /if \(tenderOpeningConfigurationFingerprint\(draft\) === initialFingerprint\) \{\s*clearDirty\(dirtyKey\);\s*\} else \{\s*markDirty\(dirtyKey\);\s*\}/);
  assert.match(configurationSource, /updateDirtyState\(\{\s*memberAccountIds: next,/);
  assert.match(configurationSource, /updateDirtyState\(\{\s*memberAccountIds: memberIds,\s*chairAccountId: nextChairId,/);
  assert.match(configurationSource, /copy\.unsavedChanges/);
  assert.match(configurationSource, /disabled=\{pending\}/);
  assert.match(localeSource, /unsavedChanges: "Your committee and opening schedule have unsaved changes\."/);
  assert.match(localeSource, /unsavedChanges: "توجد تغييرات غير محفوظة في اللجنة وموعد الفتح\."/);
  assert.match(actionsSource, /"X-CSRF-Token": csrf/);
  assert.match(actionsSource, /"Idempotency-Key": commandId\.current/);
  assert.match(actionsSource, /JSON\.stringify\(\{ commandId: commandId\.current \}\)/);
  assert.match(pageSource, /copy\.blocker\[blocker as keyof typeof copy\.blocker\]/);
  assert.match(pageSource, /const checkInNotOpen = Boolean\(ownAppointment && !ownAppointment\.checkedIn && !workspace\.readiness\.timeReached\)/);
  assert.match(pageSource, /\{checkInNotOpen \? <p className="text-muted-foreground text-sm" role="status">\{copy\.checkInOpensAt\}<\/p> : null\}/);
});

test("opening page points to the opening session and never shows bid files or prices", () => {
  assert.match(pageSource, /copy\.officialUnavailableDescription/);
  assert.match(localeSource, /Financial envelope protection has not been validated/);
  assert.match(localeSource, /تقتصر هذه الشاشة على فحص الجاهزية ولا تعرض ملفات العروض أو أسعارها أبدًا/);
  assert.match(
    pageSource,
    /<Card>\s*<CardHeader>\s*<CardTitle>\{copy\.officialUnavailable\}<\/CardTitle>\s*<CardDescription>\{copy\.officialUnavailableDescription\}<\/CardDescription>\s*<\/CardHeader>\s*<\/Card>/,
  );
  assert.doesNotMatch(
    pageSource,
    /bidLines|financialFileVersionId|decryptedAmount|bidAmount|financialAmount|openOfficial|issueMinutes|revealBids/,
  );
});

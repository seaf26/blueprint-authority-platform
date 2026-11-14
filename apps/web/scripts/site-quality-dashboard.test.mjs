import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { hasValidSiteQualitySeverityLabelLength } from "../src/lib/site-quality-label-length.mjs";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("project Site quality report is private, project scoped, and keeps SLA separate from grades", async () => {
  const [route, bff, workspace, locale, projectPage, apiService, siteOpenapi] = await Promise.all([
    read("../src/app/api/projects/[projectId]/site/quality-dashboard/route.ts"),
    read("../src/server/auth/bff.ts"),
    read("../src/app/(main)/dashboard/projects/[projectId]/site-quality/project-site-quality-workspace.tsx"),
    read("../src/lib/i18n/dashboard-locale.ts"),
    read("../src/app/(main)/dashboard/projects/[projectId]/page.tsx"),
    read("../../api/app/Modules/Site/Services/ReadProjectSiteQualityDashboard.php"),
    read("../../../contracts/openapi/phases/site.yaml"),
  ]);

  assert.match(route, /"Cache-Control": "private, no-store"/);
  assert.match(route, /projectSiteQualityDashboard\(handle, projectId, from, to\)/);
  assert.match(bff, /projectSiteQualityDashboard/);
  assert.match(bff, /Object\.keys\(data\)\.sort\(\)\.join\(','\)/);
  assert.match(bff, /isProjectSiteQualityInspection/);
  assert.match(bff, /'gradeA,gradeB,gradeC,gradeD,graded,open'/);
  assert.match(bff, /isProjectSiteQualityCounts\(data\.counts, data\.inspections\)/);
  assert.match(bff, /isProjectSiteConsultantSla\(data\.consultantSla, data\.inspections\)/);
  assert.match(bff, /isProjectSiteOpenNcrCounts\(data\.openNcrsBySeverity, data\.openNcrs\)/);
  assert.doesNotMatch(bff, /gradeA,gradeB,gradeC,gradeD,graded,open,overdue/);
  assert.match(bff, /isProjectSiteQualityAlerts/);
  assert.match(bff, /new Set\(normalizedLabels\)\.size === normalizedLabels\.length/);
  assert.match(bff, /Number\(rule\.alertAboveCount\) <= 1_000_000/);
  assert.match(workspace, /copy\.ruleDuplicate/);
  assert.match(workspace, /new Set\(normalizedLabels\)\.size !== normalizedLabels\.length/);
  assert.match(workspace, /setSeverityLabels\(\(current\) => \[\.\.\.current, label\]\)/);
  assert.match(workspace, /copy\.removeSeverity\.replace\("\{label\}", label\)/);
  assert.match(workspace, /severityLabels\.map\(\(label, index\)/);
  assert.match(workspace, /criticalSeverityLabels: labels\.length === 0 \? null : labels/);
  assert.match(workspace, /id="critical-severity-input"[\s\S]*disabled=\{rulePending\}/);
  assert.match(workspace, /disabled=\{rulePending \|\| !severityDraft\.trim\(\) \|\| severityLabels\.length >= 20\}/);
  assert.match(workspace, /disabled=\{rulePending\} min="0" max="1000000" step="1" type="number" value=\{alertAboveCount\}/);
  assert.match(locale, /Each severity label must be unique, ignoring letter case\./);
  assert.match(locale, /يجب أن يكون كل مستوى خطورة فريدًا/);
  assert.match(locale, /Commas inside a label are preserved\./);
  assert.match(locale, /تُحفظ الفواصل داخل المستوى كما هي/);
  assert.match(locale, /Use no more than 20 labels/);
  assert.match(locale, /استخدم ٢٠ مستوى كحد أقصى/);
  assert.match(bff, /sourceInspection\(item\.sourceRefs\[0\]\)\?\.grade === 'D'/);
  assert.match(bff, /inspectionCount === inspections\.length/);
  assert.match(bff, /isProjectSiteQualityNcr/);
  assert.match(bff, /grade-d-site-ncr/);
  assert.match(bff, /linkedInspectionId/);
  assert.match(apiService, /DB::table\('site_ncrs'\)/);
  assert.match(apiService, /site_grade_d_ncr_decisions/);
  assert.match(apiService, /'severity' => null/);
  assert.doesNotMatch(apiService, /\$counts\['overdue'\]/);
  assert.match(siteOpenapi, /required: \[open, graded, gradeA, gradeB, gradeC, gradeD\]/);
  assert.match(workspace, /report\.consultantSla\.overdue/);
  assert.doesNotMatch(workspace, /counts: \{[^}]*overdue/);
  assert.match(workspace, /qualitySummaries\.map/);
  assert.match(workspace, /slaSummaries\.map/);
  assert.match(workspace, /summary\.records\.map/);
  assert.match(workspace, /href=\{inspectionHref\(item\)\}/);
  assert.match(workspace, /report\.openNcrs\.filter\(\(item\) => \(item\.severity \?\? "unassigned"\) === severity\)/);
  assert.match(workspace, /href=\{ncrHref\(item\)\}/);
  assert.match(workspace, /Intl\.RelativeTimeFormat\(locale === "ar" \? "ar-EG" : "en-GB"/);
  assert.match(workspace, /copy\.issued}: <time dateTime=\{item\.issuedAt\}/);
  assert.match(workspace, /formatOpenNcrAge\(item\.issuedAt\)/);
  assert.match(workspace, /Number\.isFinite\(issuedAt\) \|\| elapsedSeconds < 0\) return null/);
  assert.match(workspace, /item\.source === "manual"[\s\S]*?&section=review#site-ncr-\$\{encodeURIComponent\(item\.ref\.recordId\)\}/);
  assert.match(workspace, /<details/);
  assert.match(workspace, /report\.counts\.gradeD/);
  assert.match(workspace, /report\.alerts/);
  assert.match(workspace, /overdueRatioAlert/);
  assert.match(workspace, /isoDate\(end, timeZone\)/);
  assert.match(workspace, /dashboard\/site\/inspections\//);
  assert.match(workspace, /site-ncr-/);
  assert.match(workspace, /<bdi dir="ltr">\{report\.period\.from\} – \{report\.period\.to\} · \{report\.period\.timeZone\}<\/bdi>/);
  assert.match(workspace, /<bdi dir="auto">\{severity === "unassigned" \? copy\.severityUnassigned : severity\}<\/bdi>/);
  assert.match(workspace, /copy\.ncrSeverity}: <bdi dir="auto">\{item\.severity \?\? copy\.severityUnassigned\}<\/bdi>/);
  assert.match(workspace, /severityUnassigned/);
  assert.match(projectPage, /lang=\{locale\} dir=\{locale === "ar" \? "rtl" : "ltr"\}/);
  assert.match(locale, /qualityDashboard: \{/);
  assert.match(locale, /ردود استشاري متأخرة/);
  assert.match(locale, /The report is temporarily unavailable\. Try again\./);
  assert.match(locale, /التقرير غير متاح مؤقتًا\. أعد المحاولة\./);
  assert.match(projectPage, /\/site-quality/);
});

test("critical NCR alerts stay disabled by default and require a scoped Owner rule", async () => {
  const [workspace, locale, route, command, reader, openapi, apiRoutes, bff, dashboardData] = await Promise.all([
    read("../src/app/(main)/dashboard/projects/[projectId]/site-quality/project-site-quality-workspace.tsx"),
    read("../src/lib/i18n/dashboard-locale.ts"),
    read("../src/app/api/projects/[projectId]/site/quality-alert-rule/route.ts"),
    read("../../api/app/Modules/Site/Services/ConfigureProjectSiteQualityAlertRule.php"),
    read("../../api/app/Modules/Site/Services/ReadProjectSiteQualityDashboard.php"),
    read("../../../contracts/openapi/phases/site.yaml"),
    read("../../api/routes/api.php"),
    read("../src/server/auth/bff.ts"),
    read("../src/server/auth/dashboard-data.mjs"),
  ]);

  assert.match(workspace, /copy\.criticalLabels/);
  assert.match(workspace, /copy\.criticalNcrAlert/);
  assert.match(workspace, /report\.openNcrs\.find/);
  assert.match(workspace, /await load\(from, to\)/);
  assert.match(locale, /criticalNcrAlert:/);
  assert.match(locale, /قاعدة التنبيه لحالات عدم المطابقة الحرجة/);
  assert.match(route, /requestHasTrustedOrigin/);
  assert.match(route, /requestHasValidCsrf/);
  assert.match(route, /criticalSeverityLabels/);
  assert.match(route, /new Set\(normalizedLabels\)\.size === normalizedLabels\.length/);
  assert.match(route, /expectedBusinessVersion\) > 4_294_967_294/);
  assert.match(route, /\^\[A-Za-z0-9\._:-\]\{3,128\}\$/);
  assert.match(route, /requestHasTrustedOrigin/);
  assert.match(command, /project\.settings\.manage/);
  assert.match(command, /owner-ceo/);
  assert.match(command, /site_quality_alert_rule_commands/);
  assert.match(command, /4_294_967_294/);
  assert.match(command, /site\.quality\.alert-rule\.configured/);
  assert.match(reader, /\$ruleLabels = null;[\s\S]*\$ruleThreshold = null;/);
  assert.match(reader, /'criticalSeverityLabels' => \$ruleLabels/);
  assert.match(reader, /'alertAboveCount' => \$ruleThreshold/);
  assert.match(reader, /'critical-ncr-count'/);
  assert.match(bff, /ncrById\.get/);
  assert.match(bff, /ncrRef\.businessVersion ===/);
  assert.match(bff, /labels\.some\(\(label\)/);
  assert.match(openapi, /configureProjectSiteQualityAlertRule/);
  assert.match(openapi, /maximum: 4294967294/);
  assert.match(dashboardData, /expectedBusinessVersion > 4_294_967_294/);
  assert.match(dashboardData, /new Set\(normalizedLabels\)\.size === normalizedLabels\.length/);
  assert.match(apiRoutes, /site\.quality-alert-rules\.configure/);
});

test("Site quality severity label limits use Unicode code points across web validation layers", async () => {
  const [workspace, route, dashboardData, bff] = await Promise.all([
    read("../src/app/(main)/dashboard/projects/[projectId]/site-quality/project-site-quality-workspace.tsx"),
    read("../src/app/api/projects/[projectId]/site/quality-alert-rule/route.ts"),
    read("../src/server/auth/dashboard-data.mjs"),
    read("../src/server/auth/bff.ts"),
  ]);
  const validLabel = "😀".repeat(32);
  const invalidLabel = "😀".repeat(33);

  assert.equal(Array.from(validLabel).length, 32);
  assert.equal(Array.from(invalidLabel).length, 33);
  assert.equal(validLabel.length, 64);
  assert.equal(invalidLabel.length, 66);
  assert.equal(hasValidSiteQualitySeverityLabelLength(validLabel), true);
  assert.equal(hasValidSiteQualitySeverityLabelLength(invalidLabel), false);

  assert.match(
    workspace,
    /hasValidSiteQualitySeverityLabelLength\(label\)/,
    "the form uses the shared code-point rule",
  );

  const validatingLayers = [
    ["form", workspace],
    ["same-origin route", route],
    ["command adapter", dashboardData],
    ["strict BFF report decoder", bff],
  ];
  for (const [layer, source] of validatingLayers) {
    assert.match(source, /hasValidSiteQualitySeverityLabelLength\(label\)/, `${layer} uses the tested helper`);
    assert.doesNotMatch(source, /Array\.from\(label\)\.length\s*[><=]/, `${layer} has no separate length guard`);
  }
});

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const preview = new URL("../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/programme/programme-source-preview.tsx", import.meta.url);
const workspace = new URL("../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/programme/programme-workspace.tsx", import.meta.url);
const proxy = new URL("../src/app/api/contracts/[contractId]/programme/[programmeId]/versions/[version]/source-file/[fileVersionId]/route.ts", import.meta.url);
const page = new URL("../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/programme/page.tsx", import.meta.url);
const copy = new URL("../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/programme/programme-copy.ts", import.meta.url);

test("programme source preview requests the exact contract, programme, version, and FileVersion through the authenticated BFF", async () => {
  const [previewSource, workspaceSource, proxySource, pageSource, copySource] = await Promise.all([
    readFile(preview, "utf8"),
    readFile(workspace, "utf8"),
    readFile(proxy, "utf8"),
    readFile(page, "utf8"),
    readFile(copy, "utf8"),
  ]);
  assert.match(workspaceSource, /<ProgrammeSourcePreview contractId=\{contractId\} programmeId=\{revision\.programme_id\} version=\{revision\.business_version\} fileVersionId=\{revision\.source_file_version_id\}/);
  assert.match(previewSource, /readBoundedPrivateFilePreview\(response\)/);
  assert.match(previewSource, /application\/octet-stream/);
  assert.match(proxySource, /downloadContractProgrammeSource\(handle, contractId, programmeId, version, fileVersionId\)/);
  assert.match(proxySource, /Cache-Control.*private, no-store/);
  assert.match(workspaceSource, /<bdi dir="auto">\{review\.reason \|\| "—"\}<\/bdi>/);
  assert.match(workspaceSource, /copy\.version}: <bdi dir="ltr">v\{review\.business_version\}<\/bdi>/);
  assert.match(workspaceSource, /copy\.revisionId}: <bdi dir="ltr">\{review\.programme_revision_id\}<\/bdi>/);
  assert.match(copySource, /revisionId: "Revision ID"/);
  assert.match(copySource, /revisionId: "معرّف الإصدار"/);
  assert.match(pageSource, /permittedProjectDetails\(handle, projectId\)/);
  assert.match(pageSource, /project\.project\.settings\.timezone/);
  assert.match(pageSource, /workspace\.projectOverview\.contractStates/);
  assert.match(pageSource, /<bdi dir="auto">\{contractState\}<\/bdi>/);
  assert.match(workspaceSource, /function actualDraftsFor\(workspace: ProgrammeWorkspaceData\)/);
  assert.match(workspaceSource, /baselineRevision\.activities\.map\(\(activity, index\)/);
  assert.match(workspaceSource, /type="number" min="0" max="100" step="any" required/);
  assert.match(workspaceSource, /copy\.includeActivity/);
  assert.match(workspaceSource, /copy\.invalidPercentComplete/);
  assert.match(workspaceSource, /copy\.actualDateOrderInvalid/);
  assert.match(workspaceSource, /function validateCashFlowDrafts\(\): boolean/);
  assert.equal((workspaceSource.match(/if \(!validateCashFlowDrafts\(\)\) return;/g) ?? []).length, 2);
  assert.match(workspaceSource, /function removeActivity\(index: number\)/);
  assert.match(workspaceSource, /setCashFlowDrafts\(reindex\)/);
  assert.match(workspaceSource, /setCashFlowErrors\(reindex\)/);
  assert.match(workspaceSource, /aria-invalid=\{Boolean\(cashFlowErrors\[index\]\)\}/);
  assert.match(workspaceSource, /disabled=\{working \|\| hasCashFlowErrors\}/);
  assert.match(copySource, /cashFlowInvalid: "Enter a JSON array of cash-flow entries/);
  assert.match(copySource, /cashFlowInvalid: "أدخل مصفوفة JSON لبنود التدفق النقدي/);
  assert.match(workspaceSource, /const correctionCandidates = workspace\.weekly_reports\.filter/);
  assert.match(workspaceSource, /const supersededReportIds = new Set\(workspace\.weekly_reports\.map\(\(report\) => report\.correction_of_report_id\)/);
  assert.match(workspaceSource, /!supersededReportIds\.has\(report\.report_id\)/);
  assert.match(workspaceSource, /supersededReportIds\.has\(report\.report_id\) \? <p/);
  assert.match(workspaceSource, /activitiesByProgrammeRevision\.get\(`\$\{report\.baseline\.programme_id\}:\$\{report\.baseline\.business_version\}`\)/);
  assert.doesNotMatch(workspaceSource, /const planned = baselineRevision\?\.activities\.find/);
  assert.match(workspaceSource, /report\.week_ending === weekEnding/);
  assert.match(workspaceSource, /<select id="correction-id"/);
  assert.match(workspaceSource, /correctionCandidates\.map\(\(report\)/);
  assert.match(workspaceSource, /\{correctionId \? <div/);
  assert.match(workspaceSource, /correctionCandidates\.length > 0 && !correctionId/);
  assert.match(workspaceSource, /if \(kind === "weekly"\) \{ setWeekEnding\(""\); setCorrectionId\(""\); setCorrectionReason\(""\); \}/);
  assert.match(workspaceSource, /const actuals = selected\.map\(\(actual\) => \(\{[\s\S]*percent_complete: Number\(actual\.percent_complete\)/);
  assert.doesNotMatch(workspaceSource, /actualJson|weekly-actuals/);
  assert.match(copySource, /includeActivity: "Include this activity in the report"/);
  assert.match(copySource, /includeActivity: "إدراج هذا النشاط في التقرير"/);
  assert.match(copySource, /invalidPercentComplete: "Enter a completion value from 0 to 100\."/);
  assert.match(copySource, /invalidPercentComplete: "أدخل نسبة إنجاز من 0 إلى 100\."/);
  assert.match(copySource, /newReport: "Create a new report"/);
  assert.match(copySource, /newReport: "إنشاء تقرير جديد"/);
  assert.match(copySource, /supersededByCorrection: "Superseded by a later correction; retained as part of the audit history\."/);
  assert.match(copySource, /supersededByCorrection: "استُبدل بتصحيح لاحق، مع الاحتفاظ به ضمن سجل التدقيق\."/);
  assert.match(workspaceSource, /const formatDateTime = \(value: string\)/);
  assert.match(workspaceSource, /formatDateTime\(review\.recorded_at\)/);
  assert.match(workspaceSource, /const formatNumber = \(value: number\) => new Intl\.NumberFormat\(locale === "ar" \? "ar-EG" : "en-US"\)/);
  assert.match(workspaceSource, /activity\.duration_days === null \? "—" : formatNumber\(activity\.duration_days\)/);
  assert.match(workspaceSource, /<Input id="correction-reason" dir="auto"/);
  assert.match(workspaceSource, /<bdi dir="auto">\{report\.correction_reason\}<\/bdi>/);
  assert.match(workspaceSource, /<bdi dir="auto">\{entry\.period\}<\/bdi>/);
  assert.match(workspaceSource, /formatNumber\(entry\.amount_minor\)\} \{entry\.currency\}/);
  assert.match(workspaceSource, /duration_days: number \| null/);
  assert.match(workspaceSource, /calendar_ref: string \| null/);
  assert.match(workspaceSource, /report\.schedule_comparison/);
  assert.match(workspaceSource, /copy\.completionVarianceUnavailable/);
  assert.match(copySource, /durationDays: "Duration \(days, optional\)"/);
  assert.match(copySource, /durationDays: "المدة \(بالأيام، اختيارية\)"/);
  assert.match(copySource, /scheduleComparison: "Schedule comparison"/);
  assert.match(copySource, /scheduleComparison: "مقارنة البرنامج"/);
  assert.match(workspaceSource, /useUnsavedDashboardNavigation\(copy\.leaveUnsavedConfirm\)/);
  assert.match(workspaceSource, /markDirty\("programme:draft"\)/);
  assert.match(workspaceSource, /markDirty\("programme:review"\)/);
  assert.match(workspaceSource, /markDirty\("programme:weekly"\)/);
  assert.match(workspaceSource, /clearDirty\("programme:draft"\)/);
  assert.match(workspaceSource, /clearDirty\("programme:review"\)/);
  assert.match(workspaceSource, /clearDirty\("programme:weekly"\)/);
  assert.match(workspaceSource, /if \(kind === "draft" && !sourceFile\) clearDirty/);
  assert.match(workspaceSource, /setSourceFileInputKey\(\(key\) => key \+ 1\)/);
  assert.match(workspaceSource, /\{hasUnsavedChanges \? <Alert role="status">/);
  assert.match(copySource, /unsavedChanges: "You have unsaved programme work\./);
  assert.match(copySource, /unsavedChanges: "لديك بيانات برنامج غير محفوظة/);
});

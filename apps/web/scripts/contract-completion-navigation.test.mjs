import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const projectPage = new URL("../src/app/(main)/dashboard/projects/[projectId]/page.tsx", import.meta.url);
const localeFile = new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url);
const loading = new URL("../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/completion/loading.tsx", import.meta.url);
const errorBoundary = new URL("../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/completion/error.tsx", import.meta.url);
const completionCopy = new URL("../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/completion/completion-copy.ts", import.meta.url);
const completionActions = new URL("../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/completion/completion-actions.tsx", import.meta.url);
const completionBff = new URL("../src/app/api/contracts/[contractId]/completion/route.ts", import.meta.url);

test("active Contract cards expose the completion workspace in English and Arabic", async () => {
  const [page, locales] = await Promise.all([readFile(projectPage, "utf8"), readFile(localeFile, "utf8")]);

  assert.match(page, /contract\.state === "Active"[\s\S]*?\/completion[\s\S]*?copy\.contractCompletion/);
  assert.match(locales, /contractCompletion: "Completion and defects"/);
  assert.match(locales, /contractCompletion: "الإنجاز والعيوب"/);
});

test("completion workspace loading and error states remain bilingual and accessible", async () => {
  const [loadingSource, errorSource, copy] = await Promise.all([
    readFile(loading, "utf8"),
    readFile(errorBoundary, "utf8"),
    readFile(completionCopy, "utf8"),
  ]);

  assert.match(loadingSource, /aria-busy="true"/);
  assert.match(loadingSource, /motion-reduce:animate-none/);
  assert.match(errorSource, /onClick=\{reset\}/);
  assert.match(copy, /metadataTitle: "Practical completion and defects/);
  assert.match(copy, /metadataTitle: "الإنجاز العملي والعيوب/);
  assert.match(copy, /unavailableDescription:/);
  assert.match(copy, /readOnlyBoundary: "Completion and defect actions record evidence only/);
  assert.match(copy, /readOnlyBoundary: "تسجل إجراءات الإنجاز والعيوب الأدلة فقط/);
});

test("completion certificate, defect, and correction evidence use the scoped in-page preview", async () => {
  const [page, copy, route, bff] = await Promise.all([
    readFile(new URL("../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/completion/page.tsx", import.meta.url), "utf8"),
    readFile(completionCopy, "utf8"),
    readFile(new URL("../src/app/api/contracts/[contractId]/completion/evidence/[fileVersionId]/content/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/server/auth/bff.ts", import.meta.url), "utf8"),
  ]);

  assert.match(page, /SiteEvidencePreview/);
  assert.match(page, /workspace\.certificate\.evidence_file_version_ids\.map/);
  assert.match(page, /defect\.evidence_file_version_ids\.map/);
  assert.match(page, /entry\.evidence_file_version_ids\.map/);
  assert.match(page, /completion\/evidence\/\$\{encodeURIComponent\(id\)\}\/content/);
  assert.match(copy, /previewFile: "Preview file"/);
  assert.match(copy, /previewFile: "معاينة الملف"/);
  assert.match(route, /downloadContractCompletionEvidence\(handle, contractId, fileVersionId\)/);
  assert.match(route, /Cache-Control.*private, no-store/);
  assert.match(bff, /requestContractCompletionEvidence:[\s\S]*?completion\/evidence\//);
});

test("defect statuses and closure decisions use bilingual presentation labels with an explicit unknown fallback", async () => {
  const [page, copy] = await Promise.all([
    readFile(new URL("../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/completion/page.tsx", import.meta.url), "utf8"),
    readFile(completionCopy, "utf8"),
  ]);

  assert.match(copy, /defectStatusOpen: "Open"/);
  assert.match(copy, /defectStatusClosed: "Closed"/);
  assert.match(copy, /closureDecisionAccept: "Correction accepted"/);
  assert.match(copy, /closureDecisionReject: "Correction rejected"/);
  assert.match(copy, /unknownEnumValue: "Unrecognized value"/);
  assert.match(copy, /defectStatusOpen: "مفتوح"/);
  assert.match(copy, /defectStatusClosed: "مغلق"/);
  assert.match(copy, /closureDecisionAccept: "قُبل التصحيح"/);
  assert.match(copy, /closureDecisionReject: "رُفض التصحيح"/);
  assert.match(copy, /unknownEnumValue: "قيمة غير معروفة"/);
  assert.match(page, /defectStatusLabels: Record<string, string> = \{ open: copy\.defectStatusOpen, closed: copy\.defectStatusClosed \}/);
  assert.match(page, /closureDecisionLabels: Record<string, string> = \{ accept: copy\.closureDecisionAccept, reject: copy\.closureDecisionReject \}/);
  assert.match(page, /Object\.hasOwn\(labels, value\)/);
  assert.match(page, /function EnumLabel\([\s\S]*?return label \?\? <>\{unknownLabel\}: <bdi dir="ltr">\{value\}<\/bdi><\/>/);
  assert.match(page, /value=\{defect\.status\} labels=\{defectStatusLabels\} unknownLabel=\{copy\.unknownEnumValue\}/);
  assert.match(page, /value=\{entry\.decision\} labels=\{closureDecisionLabels\} unknownLabel=\{copy\.unknownEnumValue\}/);
  assert.doesNotMatch(page, /<span>\{defect\.status\}<\/span>/);
});

test("completion actions use current versions, capability gates, CSRF, and idempotent command keys", async () => {
  const [actions, route, page] = await Promise.all([
    readFile(completionActions, "utf8"),
    readFile(completionBff, "utf8"),
    readFile(new URL("../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/completion/page.tsx", import.meta.url), "utf8"),
  ]);

  assert.match(actions, /workspace\.versions\.contract_record_version/);
  assert.match(actions, /workspace\.certificate\.certificate_version/);
  assert.match(actions, /commandIds\.current\.get\(fingerprint\)/);
  assert.match(actions, /X-CSRF-Token/);
  assert.match(actions, /can_configure[\s\S]*?can_issue_certificate[\s\S]*?can_countersign/);
  assert.match(actions, /can_report_defect[\s\S]*?can_record_correction[\s\S]*?can_decide_closure/);
  assert.match(route, /requestHasTrustedOrigin\(request\)/);
  assert.match(route, /requestHasValidCsrf\(request\)/);
  assert.match(route, /submitContractCompletionCommand/);
  assert.match(page, /lang=\{locale\} dir=\{locale === "ar" \? "rtl" : "ltr"\}/);
});

test("correction options are limited to server-authorized defects with a bilingual empty state", async () => {
  const [actions, copy] = await Promise.all([readFile(completionActions, "utf8"), readFile(completionCopy, "utf8")]);

  assert.match(actions, /const correctableDefects = workspace\.defects\.filter\(\(defect\) => defect\.can_record_correction\)/);
  assert.match(actions, /defectSelect\("correction-defect", correctableDefects\)/);
  assert.match(actions, /correctableDefects\.length > 0[\s\S]*?copy\.noEligibleCorrectionDefects/);
  assert.match(copy, /noEligibleCorrectionDefects: "No open current defects are assigned to your company for correction\."/);
  assert.match(copy, /noEligibleCorrectionDefects: "لا توجد عيوب حالية مفتوحة مسندة إلى شركتك لتصحيحها\."/);
});

test("completion and defect drafts use the shared guard and clear only after confirmed receipts", async () => {
  const [actions, copy] = await Promise.all([readFile(completionActions, "utf8"), readFile(completionCopy, "utf8")]);

  assert.match(actions, /useUnsavedDashboardNavigation\(copy\.leaveUnsavedConfirm\)/);
  assert.match(actions, /function formDiffersFromDefaults\(form: HTMLFormElement\)/);
  assert.match(actions, /control\.value !== control\.defaultValue/);
  assert.match(actions, /control\.value !== defaultValue/);
  assert.match(actions, /if \(formDiffersFromDefaults\(event\.currentTarget\)\) markDirty\(key\);\s*else clearDirty\(key\)/);
  assert.match(actions, /trackFormDraft\(event, "configure:contract"\)/);
  assert.match(actions, /trackFormDraft\(event, "issue:contract"\)/);
  assert.match(actions, /trackFormDraft\(event, "report:contract"\)/);
  assert.match(actions, /trackFormDraft\(event, "correct:form"\)/);
  assert.match(actions, /trackFormDraft\(event, `close:\$\{defect\.defect_id\}`\)/);
  assert.match(actions, /result\?\.status !== "created" && result\?\.status !== "replayed"/);
  assert.match(actions, /clearDirty\(action === "correct" \? "correct:form" : `\$\{action\}:\$\{resourceId \?\? "contract"\}`\)/);
  assert.match(actions, /role="status">\{copy\.unsavedStatus\}/);
  assert.match(copy, /Leave this page and discard unsaved completion or defect work\?/);
  assert.match(copy, /هل تريد مغادرة الصفحة وإهمال أعمال الإنجاز أو العيوب غير المحفوظة؟/);
});

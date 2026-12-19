import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { validatedPaymentVariationOrderNotificationTarget, validatedSiteMeetingActionProjectNotificationTarget, validatedSiteRfiAnswerProjectNotificationTarget, validatedTenderAddendumNotificationTarget, validatedTenderAlternativeDecisionNotificationTarget, validatedTenderClarificationNotificationTarget, validatedTenderPrequalificationNotificationTarget, validatedTenderEvaluationNotificationTarget } from "../src/server/auth/dashboard-data.mjs";

const singleRoute = new URL("../src/app/api/projects/[projectId]/notifications/[notificationId]/read/route.ts", import.meta.url);
const allRoute = new URL("../src/app/api/projects/[projectId]/notifications/read-all/route.ts", import.meta.url);
const panel = new URL("../src/app/(main)/dashboard/projects/[projectId]/project-notifications-panel.tsx", import.meta.url);
const programmePanel = new URL("../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/programme/programme-notifications.tsx", import.meta.url);
const bff = new URL("../src/server/auth/bff.ts", import.meta.url);
const dashboardData = new URL("../src/server/auth/dashboard-data.mjs", import.meta.url);
const dashboardDataTypes = new URL("../src/server/auth/dashboard-data.d.mts", import.meta.url);
const locale = new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url);
const programmeCopy = new URL("../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/programme/programme-copy.ts", import.meta.url);
const tenderStatus = new URL("../src/app/(main)/dashboard/tenders/[tenderId]/status/page.tsx", import.meta.url);
const tenderDocuments = new URL("../src/app/(main)/dashboard/tenders/[tenderId]/documents/page.tsx", import.meta.url);
const tenderTechnical = new URL("../src/app/(main)/dashboard/tenders/[tenderId]/evaluation/technical/page.tsx", import.meta.url);
const siteCommandCenter = new URL("../src/app/(main)/dashboard/site/site-command-center.tsx", import.meta.url);
const notificationContract = new URL("../../../contracts/openapi/phases/design.yaml", import.meta.url);

test("project notification commands enforce same-origin CSRF and use exact project-scoped paths", async () => {
  const [single, all] = await Promise.all([readFile(singleRoute, "utf8"), readFile(allRoute, "utf8")]);
  for (const route of [single, all]) {
    assert.match(route, /requestHasTrustedOrigin\(request\)\s*\|\|\s*!requestHasValidCsrf\(request\)/);
    assert.match(route, /Object\.keys\(body\)\.length !== 0/);
    assert.match(route, /Cache-Control.*private, no-store/);
  }
  assert.match(single, /markProjectNotificationRead\(handle, projectId, notificationId\)/);
  assert.match(all, /markAllProjectNotificationsRead\(handle, projectId\)/);
});

test("Tender clarification open targets require the exact event, IDs, fixed card path, and project scope", async () => {
  const projectId = "00000000-0000-0000-0000-000000000001";
  const notificationId = "00000000-0000-0000-0000-000000000002";
  const targetPath = "/dashboard/tenders/00000000-0000-0000-0000-000000000003/documents#clarification-00000000-0000-0000-0000-000000000004";
  const item = { id: notificationId, code: "tender-clarification-answered", targetPath };

  assert.equal(validatedTenderClarificationNotificationTarget(item, projectId, notificationId), targetPath);
  assert.equal(validatedTenderClarificationNotificationTarget({ ...item, targetPath: `${targetPath}?next=https://example.invalid` }, projectId, notificationId), null);
  assert.equal(validatedTenderClarificationNotificationTarget({ ...item, code: "tender-addendum-issued" }, projectId, notificationId), null);
  assert.equal(validatedTenderClarificationNotificationTarget({ ...item, targetPath: `/dashboard/projects/${projectId}/tenders/00000000-0000-0000-0000-000000000003/documents#clarification-00000000-0000-0000-0000-000000000004` }, projectId, notificationId), null);
  assert.equal(validatedTenderClarificationNotificationTarget(item, "not-a-project-id", notificationId), null);

  const [bffSource, serviceSource] = await Promise.all([
    readFile(new URL("../src/server/auth/bff.ts", import.meta.url), "utf8"),
    readFile(new URL("../../api/app/Modules/ProjectNotifications/Services/ProjectNotifications.php", import.meta.url), "utf8"),
  ]);
  assert.match(bffSource, /\/api\/v1\/projects\/\$\{encodeURIComponent\(projectId\)\}\/notifications\/\$\{encodeURIComponent\(notificationId\)\}/);
  assert.match(serviceSource, /where\('id', \$notificationId\)->where\('project_id', \$projectId\)/);
});

test("Tender addendum open targets require the exact event, UUIDs, and fixed documents path", async () => {
  const projectId = "00000000-0000-0000-0000-000000000001";
  const notificationId = "00000000-0000-0000-0000-000000000002";
  const targetPath = "/dashboard/tenders/00000000-0000-0000-0000-000000000003/documents";
  const item = { id: notificationId, code: "tender-addendum-issued", targetPath };

  assert.equal(validatedTenderAddendumNotificationTarget(item, projectId, notificationId), targetPath);
  assert.equal(validatedTenderAddendumNotificationTarget({ ...item, targetPath: `${targetPath}?next=https://example.invalid` }, projectId, notificationId), null);
  assert.equal(validatedTenderAddendumNotificationTarget({ ...item, targetPath: "/dashboard/tenders/not-a-uuid/documents" }, projectId, notificationId), null);
  assert.equal(validatedTenderAddendumNotificationTarget({ ...item, targetPath: "/dashboard/tenders/00000000-0000-0000-0000-000000000003/documents/extra" }, projectId, notificationId), null);
  assert.equal(validatedTenderAddendumNotificationTarget({ ...item, id: "not-a-uuid" }, projectId, notificationId), null);
  assert.equal(validatedTenderAddendumNotificationTarget({ ...item, code: "tender-clarification-answered" }, projectId, notificationId), null);
  assert.equal(validatedTenderAddendumNotificationTarget(item, "not-a-project-id", notificationId), null);
  assert.equal(validatedTenderAddendumNotificationTarget(item, projectId, "not-a-notification-id"), null);
  const bffSource = await readFile(bff, "utf8");
  assert.match(bffSource, /validatedTenderAddendumNotificationTarget\(item, projectId, notificationId\)/);
  assert.match(bffSource, /tenderClarificationTargetPath \?\? tenderAddendumTargetPath \?\? /);
});

test("Tender alternative decision notice opens only the Contractor documents workspace", async () => {
  const projectId = "00000000-0000-0000-0000-000000000001";
  const notificationId = "00000000-0000-0000-0000-000000000002";
  const targetPath = "/dashboard/tenders/00000000-0000-0000-0000-000000000003/documents";
  const item = { id: notificationId, code: "tender-alternative-decision-recorded", targetPath };
  assert.equal(validatedTenderAlternativeDecisionNotificationTarget(item, projectId, notificationId), targetPath);
  assert.equal(validatedTenderAlternativeDecisionNotificationTarget({ ...item, targetPath: `${targetPath}?next=/dashboard/site` }, projectId, notificationId), null);
  assert.equal(validatedTenderAlternativeDecisionNotificationTarget({ ...item, targetPath: "/dashboard/tenders/not-a-uuid/documents" }, projectId, notificationId), null);
  assert.equal(validatedTenderAlternativeDecisionNotificationTarget({ ...item, code: "tender-addendum-issued" }, projectId, notificationId), null);
  const [bffSource, panelSource, localeSource, contractSource, statusSource, declarationSource] = await Promise.all([
    readFile(bff, "utf8"), readFile(panel, "utf8"), readFile(locale, "utf8"),
    readFile(notificationContract, "utf8"), readFile(tenderStatus, "utf8"), readFile(dashboardDataTypes, "utf8"),
  ]);
  assert.match(bffSource, /validatedTenderAlternativeDecisionNotificationTarget\(item, projectId, notificationId\)/);
  assert.match(panelSource, /tender-alternative-decision-recorded/);
  assert.match(localeSource, /tenderAlternativeDecisionNotice:[\s\S]*?final technical decision/);
  assert.match(localeSource, /tenderAlternativeDecisionNotice:[\s\S]*?قرارًا فنيًا نهائيًا/);
  assert.match(statusSource, /tender-alternative-decision-recorded/);
  assert.match(declarationSource, /ProjectNotificationsResult[\s\S]*?tender-alternative-decision-recorded/);
  assert.match(contractSource, /code: \{ const: tender-alternative-decision-recorded \}[\s\S]*?documents/);
});

test("Tender prequalification notices open only the exact workspace path", async () => {
  const projectId = "00000000-0000-0000-0000-000000000001";
  const notificationId = "00000000-0000-0000-0000-000000000002";
  const targetPath = "/dashboard/tenders/00000000-0000-0000-0000-000000000003/prequalification";
  const item = { id: notificationId, code: "tender-prequalification-decision-recorded", targetPath };

  assert.equal(validatedTenderPrequalificationNotificationTarget(item, projectId, notificationId), targetPath);
  assert.equal(validatedTenderPrequalificationNotificationTarget({ ...item, targetPath: `${targetPath}?next=/dashboard/site` }, projectId, notificationId), null);
  assert.equal(validatedTenderPrequalificationNotificationTarget({ ...item, targetPath: "/dashboard/tenders/not-a-uuid/prequalification" }, projectId, notificationId), null);
  assert.equal(validatedTenderPrequalificationNotificationTarget({ ...item, code: "tender-addendum-issued" }, projectId, notificationId), null);
  assert.equal(validatedTenderPrequalificationNotificationTarget({ ...item, id: "not-a-uuid" }, projectId, notificationId), null);
  const bffSource = await readFile(bff, "utf8");
  assert.match(bffSource, /validatedTenderPrequalificationNotificationTarget\(item, projectId, notificationId\)/);
  assert.match(bffSource, /tenderClarificationTargetPath \?\? tenderAddendumTargetPath \?\? tenderAlternativeDecisionTargetPath \?\? tenderPrequalificationTargetPath/);
});

test("Tender technical evaluation notices accept only the exact technical workspace", async () => {
  const projectId = "00000000-0000-0000-0000-000000000001";
  const notificationId = "00000000-0000-0000-0000-000000000002";
  const targetPath = "/dashboard/tenders/00000000-0000-0000-0000-000000000003/evaluation/technical";
  const item = { id: notificationId, code: "tender-evaluation-committee-assigned", targetPath };
  assert.equal(validatedTenderEvaluationNotificationTarget(item, projectId, notificationId), targetPath);
  assert.equal(validatedTenderEvaluationNotificationTarget({ ...item, targetPath: `${targetPath}?next=/dashboard/site` }, projectId, notificationId), null);
  assert.equal(validatedTenderEvaluationNotificationTarget({ ...item, targetPath: "/dashboard/tenders/not-a-uuid/evaluation/technical" }, projectId, notificationId), null);
  assert.equal(validatedTenderEvaluationNotificationTarget({ ...item, code: "tender-prequalification-decision-recorded" }, projectId, notificationId), null);
  const [bffSource, panelSource, localeSource, contractSource, declarationSource, dashboardDataSource] = await Promise.all([readFile(bff, "utf8"), readFile(panel, "utf8"), readFile(locale, "utf8"), readFile(notificationContract, "utf8"), readFile(dashboardDataTypes, "utf8"), readFile(dashboardData, "utf8")]);
  assert.match(bffSource, /validatedTenderEvaluationNotificationTarget\(item, projectId, notificationId\)/);
  assert.match(panelSource, /tender-evaluation-committee-assigned/);
  assert.match(panelSource, /payment-variation-order-decision-recorded/);
  assert.match(declarationSource, /ProjectNotificationsResult[\s\S]*?payment-variation-order-decision-recorded/);
  assert.match(bffSource, /validatedPaymentVariationOrderNotificationTarget\(item, projectId, notificationId\)/);
  assert.match(bffSource, /variationOrderTargetPath/);
  assert.match(dashboardDataSource, /validatedPaymentVariationOrderNotificationTarget\(item, projectId, item\?\.id\)/);
  assert.match(declarationSource, /export function validatedPaymentVariationOrderNotificationTarget\([\s\S]*?\): string \| null/);
  assert.equal(validatedPaymentVariationOrderNotificationTarget({ id: notificationId, code: "payment-variation-order-decision-recorded", targetPath: "/dashboard/projects/00000000-0000-0000-0000-000000000001/contracts/00000000-0000-0000-0000-000000000007/payments#variation-order-00000000-0000-0000-0000-000000000006" }, projectId, notificationId), "/dashboard/projects/00000000-0000-0000-0000-000000000001/contracts/00000000-0000-0000-0000-000000000007/payments#variation-order-00000000-0000-0000-0000-000000000006");
  assert.match(localeSource, /paymentVariationOrderDecisionNotice:/);
  assert.match(localeSource, /tenderEvaluationCommitteeAssignedNotice:[\s\S]*?تم تكليفك بالتقييم الفني/);
  assert.match(contractSource, /code: \{ const: tender-evaluation-committee-assigned \}[\s\S]*?evaluation\/technical/);
  assert.match(contractSource, /tender-evaluation-committee-assigned \}[\s\S]*?\[0-9a-f\]\{8\}-\[0-9a-f\]\{4\}-\[0-9a-f\]\{4\}-\[0-9a-f\]\{4\}-\[0-9a-f\]\{12\}\/evaluation\/technical/);
  assert.match(contractSource, /payment-variation-order-decision-recorded/);
  assert.match(contractSource, /code: \{ const: payment-variation-order-decision-recorded \}[\s\S]*?targetPath:[\s\S]*?pattern: '\^\/dashboard\/projects\/\[0-9a-f\]\{8\}-\[0-9a-f\]\{4\}-\[0-9a-f\]\{4\}-\[0-9a-f\]\{4\}-\[0-9a-f\]\{12\}\/contracts\/\[0-9a-f\]\{8\}-\[0-9a-f\]\{4\}-\[0-9a-f\]\{4\}-\[0-9a-f\]\{4\}-\[0-9a-f\]\{12\}\/payments#variation-order-\[0-9a-f\]\{8\}-\[0-9a-f\]\{4\}-\[0-9a-f\]\{4\}-\[0-9a-f\]\{4\}-\[0-9a-f\]\{12\}\$'/);
  assert.doesNotMatch(bffSource, /variationOrderTargetParts/);
});

test("Tender committee assignment notices appear in technical review without project-wide mark-all", async () => {
  const [pageSource, panelSource] = await Promise.all([readFile(tenderTechnical, "utf8"), readFile(panel, "utf8")]);
  assert.match(pageSource, /projectNotifications\(handle, review\.workspace\.projectId\)/);
  assert.match(pageSource, /allowedCodes=\{EVALUATION_NOTICE_CODES\}/);
  assert.match(pageSource, /allowMarkAll=\{false\}/);
  assert.match(pageSource, /notifications\.status !== "inaccessible"/);
  assert.match(panelSource, /allowMarkAll && status === "ready" && unreadCount > 0/);
  assert.match(panelSource, /notificationId === null/);
});

test("Design notification read actions wait for confirmed results and include English and Arabic labels", async () => {
  const [panelSource, bffSource, dashboardDataSource, localeSource] = await Promise.all([readFile(panel, "utf8"), readFile(bff, "utf8"), readFile(dashboardData, "utf8"), readFile(locale, "utf8")]);
  assert.match(panelSource, /X-CSRF-Token/);
  assert.match(panelSource, /if \(!response\.ok[\s\S]*setFailed\(true\)/);
  assert.match(panelSource, /router\.refresh\(\)/);
  assert.match(panelSource, /item\.targetPath === `\/dashboard\/projects\/\$\{projectId\}\/design#design-concept-approvals`/);
  assert.doesNotMatch(panelSource, /item\.targetPath === `\/dashboard\/projects\/\$\{projectId\}#design-concept-approvals`/);
  assert.match(panelSource, /if \(!expectedTarget\) return null/);
  assert.match(bffSource, /design-concept-approved/);
  assert.match(bffSource, /design-concept-returned-for-revision/);
  assert.match(bffSource, /design-revision-ceo-approved/);
  assert.match(bffSource, /design-revision-ceo-rejected/);
  assert.match(bffSource, /revisionDecisionTargetParts\?\.\[1\] === projectId/);
  assert.match(bffSource, /revisionDecisionTargetParts\[0\] === item\.targetPath/);
  assert.match(bffSource, /!revisionDecisionTarget/);
  assert.match(panelSource, /revisionCeoApprovedNotice/);
  assert.match(panelSource, /revisionCeoRejectedNotice/);
  assert.match(bffSource, /item\.targetPath\.match\(\/\^\\\/dashboard\\\/projects\\\/\(\[0-9a-f\]\{8\}.*\\\/design#design-concept-approvals\$\/i\)/);
  assert.match(bffSource, /conceptTargetParts\?\.\[1\] === projectId/);
  assert.match(bffSource, /conceptTargetParts\[0\] === item\.targetPath/);
  assert.match(dashboardDataSource, /tender-bid-deadline-extended/);
  assert.match(dashboardDataSource, /tender-addendum-issued/);
  assert.match(dashboardDataSource, /tender-clarification-answered/);
  assert.match(dashboardDataSource, /tender-prequalification-decision-recorded/);
  assert.match(bffSource, /design-comment-assigned/);
  assert.match(bffSource, /design-comment-ready-for-review/);
  assert.match(bffSource, /design-comment-returned/);
  assert.match(localeSource, /markAllNotificationsRead: "Mark all read"/);
  assert.match(localeSource, /markAllNotificationsRead: "تعليم الكل كمقروء"/);
  assert.match(localeSource, /conceptReturnedNotice: "Your Architectural concept was returned for revision\."/);
  assert.match(localeSource, /conceptReturnedNotice: "أُعيد المفهوم المعماري الذي قدمته للمراجعة والتعديل\."/);
  assert.match(localeSource, /revisionCeoApprovedNotice: "Your drawing revision was approved by the Owner CEO\."/);
  assert.match(localeSource, /revisionCeoRejectedNotice: "Your drawing revision was rejected by the Owner CEO\. Open its history for the recorded reason\."/);
  assert.match(localeSource, /revisionCeoApprovedNotice: "وافق الرئيس التنفيذي للمالك على مراجعة الرسم التي قدمتها\."/);
  assert.match(localeSource, /revisionCeoRejectedNotice: "رفض الرئيس التنفيذي للمالك مراجعة الرسم\. افتح سجلها للاطلاع على السبب المسجل\."/);
  assert.match(localeSource, /commentAssignedNotice: "A Design comment was assigned to you\."/);
  assert.match(localeSource, /commentAssignedNotice: "تم إسناد تعليق تصميم إليك\."/);
  assert.match(localeSource, /commentReadyForReviewNotice: "A Consultant correction is ready for your review\."/);
  assert.match(localeSource, /commentReadyForReviewNotice: "تصحيح الاستشاري جاهز لمراجعتك\."/);
  assert.match(localeSource, /commentReturnedNotice: "The comment was returned to you for further response\."/);
  assert.match(localeSource, /commentReturnedNotice: "أُعيد التعليق إليك لاستكمال الرد\."/);
  assert.match(localeSource, /tenderDeadlineExtendedNotice: "The bid submission deadline for this Tender was extended\."/);
  assert.match(localeSource, /tenderDeadlineExtendedNotice: "تم تمديد الموعد النهائي لتقديم العروض لهذه المناقصة\."/);
  assert.match(localeSource, /tenderAddendumIssuedNotice: "A new Tender addendum was issued\. Review it and acknowledge the exact version\."/);
  assert.match(localeSource, /tenderAddendumIssuedNotice: "صدر ملحق جديد للمناقصة\. راجعه وأكّد استلام الإصدار المحدد\."/);
  assert.match(localeSource, /tenderClarificationAnsweredNotice: "Your Tender clarification received a response\. Review the response in your documents workspace\."/);
  assert.match(localeSource, /tenderClarificationAnsweredNotice: "تم الرد على استفسارك بشأن المناقصة\. راجع الرد في مساحة مستنداتك\."/);
  assert.match(localeSource, /tenderPrequalificationDecisionNotice: "The Owner recorded a prequalification decision\./);
  assert.match(localeSource, /tenderPrequalificationDecisionNotice: "سجّل المالك قرارًا بشأن التأهيل المسبق\./);
  assert.match(localeSource, /notificationReadFailed:/);
});

test("project notification live stream is bounded, private, current-session, and validates module event targets", async () => {
  const streamRoute = new URL("../src/app/api/projects/[projectId]/notifications/stream/route.ts", import.meta.url);
  const [routeSource, apiSource, bffSource, panelSource, programmePanelSource, tenderStatusSource, tenderDocumentsSource, contractSource, localeSource] = await Promise.all([
    readFile(streamRoute, "utf8"),
    readFile(new URL("../../api/app/Modules/ProjectNotifications/Http/Controllers/StreamProjectNotificationsController.php", import.meta.url), "utf8"),
    readFile(bff, "utf8"),
    readFile(panel, "utf8"),
    readFile(programmePanel, "utf8"),
    readFile(tenderStatus, "utf8"),
    readFile(tenderDocuments, "utf8"),
    readFile(notificationContract, "utf8"),
    readFile(locale, "utf8"),
  ]);
  const serviceSource = await readFile(new URL("../../api/app/Modules/ProjectNotifications/Services/ProjectNotifications.php", import.meta.url), "utf8");
  const paymentDecisionResolver = await readFile(new URL("../../api/app/Modules/Payments/Services/PaymentVariationOrderDecisionNoticeResolver.php", import.meta.url), "utf8");
  const paymentLifecycle = await readFile(new URL("../../api/app/Modules/Payments/Services/VariationOrderLifecycle.php", import.meta.url), "utf8");
  assert.match(serviceSource, /customerAccountFor\(\$user\)[\s\S]*?canReadProject\(\$user, \$projectId\)/);
  assert.match(paymentLifecycle, /recordIfCurrent\([\s\S]*?PaymentVariationOrderDecisionNoticeResolver::SOURCE_TYPE/);
  assert.match(paymentDecisionResolver, /created_by_customer_account_id', \$recipientAccountId/);
  assert.match(paymentDecisionResolver, /version\.contract_business_version', '=', 'decision\.contract_business_version'/);
  assert.match(paymentDecisionResolver, /payment_variation_order_commands/);
  assert.match(paymentDecisionResolver, /->where\('action', \$expectedAction\)/);
  assert.match(paymentDecisionResolver, /canReadContract\(/);
  assert.match(apiSource, /notifications->list\(\$user, \$projectId\)/);
  assert.match(apiSource, /if \(!\s*\$user instanceof User \|\| \$notifications->list\(\$user, \$projectId\)\['status'\] !== 'ready'\)/);
  assert.match(apiSource, /for \(\$tick = 0; \$tick < 25; \$tick\+\+\)/);
  assert.match(apiSource, /\$result = \$notifications->list\(\$user, \$projectId\);[\s\S]*?\$result\['status'\] !== 'ready'[\s\S]*?access-revoked/);
  assert.match(apiSource, /access-revoked/);
  assert.match(apiSource, /private, no-store, no-transform/);
  assert.match(routeSource, /projectNotificationStream\(handle, projectId\)/);
  assert.match(routeSource, /private, no-store, no-transform/);
  assert.match(bffSource, /Accept: "text\/event-stream"/);
  assert.match(panelSource, /new EventSource\(`/);
  assert.match(panelSource, /stream\.close\(\)/);
  assert.match(panelSource, /if \(revokedRef\.current\) return;/);
  assert.match(panelSource, /const onAccessRevoked = \(\) => \{[\s\S]*?revokedRef\.current = true;[\s\S]*?setItems\(\[\]\);[\s\S]*?setPending\(null\);[\s\S]*?stream\.close\(\);/);
  assert.match(panelSource, /payload\?\.projectId !== projectId/);
  assert.match(panelSource, /expectedTarget/);
  assert.match(panelSource, /programmeApprovedNotice/);
  assert.match(panelSource, /programmeReturnedNotice/);
  assert.match(panelSource, /tender-bid-deadline-extended/);
  assert.match(panelSource, /tender-addendum-issued/);
  assert.match(panelSource, /tender-clarification-answered/);
  assert.match(panelSource, /tender-prequalification-decision-recorded/);
  assert.match(panelSource, /allowedCodes/);
  assert.match(tenderStatusSource, /projectNotifications\(handle, workspace\.projectId\)/);
  assert.match(tenderStatusSource, /allowedCodes=\{TENDER_NOTICE_CODES\}/);
  assert.match(tenderDocumentsSource, /projectNotifications\(handle, result\.package\.projectId\)/);
  assert.match(tenderDocumentsSource, /allowedCodes=\{TENDER_ADDENDUM_NOTICE_CODES\}/);
  assert.match(tenderDocumentsSource, /initialItems=\{notifications\?\.status === "ready" \? notifications\.items : \[\]\}/);
  // The question thread now lives in its own chat component (owner request 19 Dec 2026).
  const tenderChatSource = await readFile(new URL("../src/app/(main)/dashboard/tenders/[tenderId]/documents/tender-clarification-chat.tsx", import.meta.url), "utf8");
  assert.match(tenderChatSource, /id=\{`clarification-\$\{item\.id\}`\}/);
  assert.match(contractSource, /code: \{ const: tender-bid-deadline-extended \}[\s\S]*?pattern: '\^\/dashboard\/tenders\/\[0-9a-f-\]\{36\}\/status\$'/);
  assert.match(contractSource, /code: \{ const: tender-addendum-issued \}[\s\S]*?pattern: '\^\/dashboard\/tenders\/\[0-9a-f-\]\{36\}\/documents\$'/);
  assert.match(contractSource, /code: \{ const: tender-clarification-answered \}[\s\S]*?pattern: '\^\/dashboard\/tenders\/\[0-9a-f-\]\{36\}\/documents#clarification-\[0-9a-f-\]\{36\}\$'/);
  assert.match(contractSource, /code: \{ const: tender-prequalification-decision-recorded \}[\s\S]*?pattern: '\^\/dashboard\/tenders\/\[0-9a-f-\]\{36\}\/prequalification\$'/);
  assert.match(panelSource, /paymentQuantityReviewedNotice/);
  assert.match(panelSource, /payments#ipc-claim-/);
  assert.match(programmePanelSource, /new EventSource\(`/);
  assert.match(programmePanelSource, /parseInboxEvent\(event\.data, projectId, contractId\)/);
  assert.match(programmePanelSource, /if \(revokedRef\.current\) return;/);
  assert.match(programmePanelSource, /const onAccessRevoked = \(\) => \{[\s\S]*?revokedRef\.current = true;[\s\S]*?setVisibleItems\(\[\]\);[\s\S]*?setPending\(null\);[\s\S]*?stream\.close\(\);/);
  assert.match(programmePanelSource, /targetPattern/);
  assert.match(localeSource, /programmeApprovedNotice: "Your Contract programme version was approved\."/);
  assert.match(localeSource, /programmeApprovedNotice: "تم اعتماد نسخة برنامج التنفيذ الخاصة بعقدك\."/);
});

test("Contract programme notification inbox can mark all read in English and Arabic", async () => {
  const [panelSource, copySource] = await Promise.all([readFile(programmePanel, "utf8"), readFile(programmeCopy, "utf8")]);
  assert.match(panelSource, /\/notifications\/read-all`/);
  assert.match(panelSource, /X-CSRF-Token/);
  assert.match(panelSource, /if \(!response\.ok[\s\S]*setFailed\(true\)/);
  assert.match(panelSource, /router\.refresh\(\)/);
  assert.match(panelSource, /items\.some\(\(item\) => item\.readAt === null\)/);
  assert.match(copySource, /markAllRead: "Mark all read"/);
  assert.match(copySource, /markAllRead: "تعليم الكل كمقروء"/);
});

test("project notification category preferences are local, scoped, bilingual, and presentation-only", async () => {
  const [panelSource, localeSource] = await Promise.all([readFile(panel, "utf8"), readFile(locale, "utf8")]);
  for (const [code, category] of [
    ["design-transmittal-review-assigned", "Design"],
    ["design-concept-approved", "Design"],
    ["design-concept-returned-for-revision", "Design"],
    ["design-revision-ceo-approved", "Design"],
    ["design-revision-ceo-rejected", "Design"],
    ["design-comment-assigned", "Design"],
    ["design-comment-ready-for-review", "Design"],
    ["design-comment-returned", "Design"],
    ["contract-programme-approved", "Contract"],
    ["contract-programme-returned", "Contract"],
    ["payment-ipc-quantity-reviewed", "Payments"],
    ["payment-ipc-re-certified", "Payments"],
    ["payment-ipc-returned-to-qs", "Payments"],
    ["payment-ipc-owner-dispute-reviewed", "Payments"],
    ["payment-ipc-owner-instruction-recorded", "Payments"],
    ["tender-bid-deadline-extended", "Tender"],
    ["tender-addendum-issued", "Tender"],
    ["tender-clarification-answered", "Tender"],
    ["tender-prequalification-decision-recorded", "Tender"],
    ["tender-evaluation-committee-assigned", "Tender"],
    ["tender-alternative-decision-recorded", "Tender"],
    ["site-rfi-answer-issued", "Site"],
    ["site-meeting-action-completed", "Site"],
  ]) assert.match(panelSource, new RegExp(`"${code}": "${category}"`));
  assert.match(panelSource, /blueprint:project-notifications:v1:\$\{projectId\}/);
  assert.match(panelSource, /localStorage\.getItem\(notificationPreferencesKey\(projectId\)\)/);
  assert.match(panelSource, /localStorage\.setItem\(notificationPreferencesKey\(preferences\.projectId\)/);
  assert.match(panelSource, /catch \{\s*return defaults;/);
  assert.match(panelSource, /catch \{\s*\/\/ Preferences are optional; storage failures must not interrupt the inbox\./);
  assert.match(panelSource, /filter: "all", hiddenCategories: \[\]/);
  assert.match(panelSource, /!currentPreferences\.hiddenCategories\.includes\(category\)/);
  assert.match(panelSource, /currentPreferences\.filter === "all" \|\| currentPreferences\.filter === category/);
  assert.match(panelSource, /const updatePreferences = \(update: \(current: NotificationPreferences\)/);
  const preferenceUpdater = panelSource.match(/const updatePreferences = \(update: \(current: NotificationPreferences\)[\s\S]*?\n  };/)?.[0] ?? "";
  assert.doesNotMatch(preferenceUpdater, /fetch\(|markRead\(|router\.refresh\(\)/);
  assert.match(panelSource, /const unreadCount = items\.filter/);
  assert.match(panelSource, /visibleItems\.length > 0/);
  assert.match(localeSource, /notificationCategoryFilter: "Filter by category"/);
  assert.match(localeSource, /notificationCategoryFilter: "التصفية حسب الفئة"/);
  assert.match(localeSource, /noVisibleNotifications: "No notifications match the selected category and visibility settings\."/);
  assert.match(localeSource, /noVisibleNotifications: "لا توجد إشعارات تطابق الفئة وإعدادات الظهور المحددة\."/);
  assert.match(localeSource, /notificationPreferenceScope: "Mark all read applies to every project notice/);
  assert.match(localeSource, /notificationPreferenceScope: "يشمل إجراء تعليم الكل كمقروء جميع إشعارات المشروع/);
});

test("Site RFI answer project notices use one fixed project and Contract scoped destination", async () => {
  const projectId = "00000000-0000-0000-0000-000000000001";
  const contractId = "00000000-0000-0000-0000-000000000002";
  const rfiId = "00000000-0000-0000-0000-000000000003";
  const notificationId = "00000000-0000-0000-0000-000000000004";
  const targetPath = `/dashboard/site?projectId=${projectId}&contractId=${contractId}#site-rfi-${rfiId}`;
  const item = { id: notificationId, code: "site-rfi-answer-issued", targetPath };
  assert.equal(validatedSiteRfiAnswerProjectNotificationTarget(item, projectId, notificationId), targetPath);
  assert.equal(validatedSiteRfiAnswerProjectNotificationTarget({ ...item, targetPath: `${targetPath}&next=https://example.invalid` }, projectId, notificationId), null);
  assert.equal(validatedSiteRfiAnswerProjectNotificationTarget({ ...item, code: "site-rfi-assigned" }, projectId, notificationId), null);
  assert.equal(validatedSiteRfiAnswerProjectNotificationTarget({ ...item, targetPath: targetPath.replace(projectId, contractId) }, projectId, notificationId), null);
  const [panelSource, localeSource, bffSource, dataSource, typeSource, contractSource, siteSource] = await Promise.all([
    readFile(panel, "utf8"), readFile(locale, "utf8"), readFile(bff, "utf8"), readFile(dashboardData, "utf8"), readFile(dashboardDataTypes, "utf8"), readFile(notificationContract, "utf8"), readFile(siteCommandCenter, "utf8"),
  ]);
  assert.match(panelSource, /siteRfiAnswerIssuedNotice/);
  assert.match(panelSource, /site-rfi-answer-issued/);
  assert.match(localeSource, /siteRfiAnswerIssuedNotice: "The Consultant issued an answer to your Site RFI/);
  assert.match(localeSource, /siteRfiAnswerIssuedNotice: "أصدر الاستشاري ردًا على طلب المعلومات الخاص بالموقع/);
  assert.match(bffSource, /validatedSiteRfiAnswerProjectNotificationTarget/);
  assert.match(dataSource, /validatedSiteRfiAnswerProjectNotificationTarget/);
  assert.match(typeSource, /site-rfi-answer-issued/);
  assert.match(contractSource, /code: \{ const: site-rfi-answer-issued \}[\s\S]*?site-rfi-/);
  assert.match(siteSource, /allowedCodes=\{\["site-rfi-answer-issued",\s*"site-meeting-action-completed"\]\}/);
  assert.match(siteSource, /allowMarkAll=\{false\}/);
});

test("completed meeting action project notices accept only the fixed Site meeting destination", async () => {
  const projectId = "00000000-0000-0000-0000-000000000011";
  const contractId = "00000000-0000-0000-0000-000000000012";
  const minutesId = "00000000-0000-0000-0000-000000000013";
  const notificationId = "00000000-0000-0000-0000-000000000014";
  const targetPath = `/dashboard/site?projectId=${projectId}&contractId=${contractId}&meetingMinutesId=${minutesId}#site-meeting-minutes`;
  const item = { id: notificationId, code: "site-meeting-action-completed", targetPath };
  assert.equal(validatedSiteMeetingActionProjectNotificationTarget(item, projectId, notificationId), targetPath);
  assert.equal(validatedSiteMeetingActionProjectNotificationTarget({ ...item, targetPath: `${targetPath}&actionText=private` }, projectId, notificationId), null);
  assert.equal(validatedSiteMeetingActionProjectNotificationTarget({ ...item, targetPath: targetPath.replace(projectId, contractId) }, projectId, notificationId), null);
  assert.equal(validatedSiteMeetingActionProjectNotificationTarget({ ...item, code: "site-rfi-answer-issued" }, projectId, notificationId), null);
  const [panelSource, localeSource, bffSource, dataSource, typeSource, contractSource] = await Promise.all([
    readFile(panel, "utf8"), readFile(locale, "utf8"), readFile(bff, "utf8"), readFile(dashboardData, "utf8"), readFile(dashboardDataTypes, "utf8"), readFile(notificationContract, "utf8"),
  ]);
  assert.match(panelSource, /siteMeetingActionCompletedNotice/);
  assert.match(panelSource, /site-meeting-action-completed/);
  assert.match(localeSource, /siteMeetingActionCompletedNotice: "A Site meeting action was completed/);
  assert.match(localeSource, /siteMeetingActionCompletedNotice: "اكتمل إجراء من إجراءات اجتماع الموقع/);
  assert.match(bffSource, /validatedSiteMeetingActionProjectNotificationTarget/);
  assert.match(dataSource, /validatedSiteMeetingActionProjectNotificationTarget/);
  assert.match(typeSource, /validatedSiteMeetingActionProjectNotificationTarget/);
  assert.match(contractSource, /site-meeting-action-completed/);
  assert.match(contractSource, /#site-meeting-minutes/);
});

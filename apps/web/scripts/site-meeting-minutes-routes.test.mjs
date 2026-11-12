import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const bff = new URL("../src/server/auth/bff.ts", import.meta.url);
const issueRoute = new URL("../src/app/api/contracts/[contractId]/site-meeting-minutes/route.ts", import.meta.url);
const historyRoute = new URL(
  "../src/app/api/contracts/[contractId]/site-meeting-minutes/history/route.ts",
  import.meta.url,
);
const detailRoute = new URL(
  "../src/app/api/contracts/[contractId]/site-meeting-minutes/[meetingMinutesId]/route.ts",
  import.meta.url,
);
const followUpRoute = new URL(
  "../src/app/api/contracts/[contractId]/site-meeting-minutes/[meetingMinutesId]/follow-ups/route.ts",
  import.meta.url,
);
const uploadRoute = new URL(
  "../src/app/api/contracts/[contractId]/site-meeting-minutes/[meetingMinutesId]/actions/[actionId]/evidence/route.ts",
  import.meta.url,
);
const downloadRoute = new URL(
  "../src/app/api/contracts/[contractId]/site-meeting-minutes/[meetingMinutesId]/actions/[actionId]/evidence/[fileVersionId]/route.ts",
  import.meta.url,
);
const completeRoute = new URL(
  "../src/app/api/contracts/[contractId]/site-meeting-minutes/[meetingMinutesId]/actions/[actionId]/complete/route.ts",
  import.meta.url,
);
const dashboard = new URL("../src/app/(main)/dashboard/site/site-meeting-minutes.tsx", import.meta.url);
const locale = new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url);

test("meeting-minutes BFF keeps API tokens server-side and forwards only documented scoped operations", async () => {
  const source = await readFile(bff, "utf8");
  for (const name of [
    "issueSiteMeetingMinutes",
    "issueSiteMeetingFollowUp",
    "completeSiteMeetingAction",
    "uploadSiteMeetingActionEvidence",
    "downloadSiteMeetingActionEvidence",
    "siteMeetingMinutes",
    "siteMeetingMinutesHistory",
  ])
    assert.match(source, new RegExp(`export async function ${name}`));
  assert.match(source, /\/api\/v1\/site\/meeting-minutes/);
  assert.match(source, /\/commands:complete/);
  assert.match(source, /Idempotency-Key/);
  assert.match(source, /contractId !== input\.contractId/);
  assert.match(source, /\/api\/v1\/contracts\/\$\{encodeURIComponent\(value\.contractId\)\}\/site\/meeting-minutes/);
});

test("meeting-minutes routes are session-bound, private, and reject browser-owned authority", async () => {
  const issue = await readFile(issueRoute, "utf8");
  const history = await readFile(historyRoute, "utf8");
  const detail = await readFile(detailRoute, "utf8");
  const followUp = await readFile(followUpRoute, "utf8");
  const upload = await readFile(uploadRoute, "utf8");
  const download = await readFile(downloadRoute, "utf8");
  const complete = await readFile(completeRoute, "utf8");

  for (const source of [issue, followUp, upload, complete])
    assert.match(source, /requestHasTrustedOrigin\(request\)\s*\|\|\s*!requestHasValidCsrf\(request\)/);
  for (const source of [issue, history, detail, followUp, upload, complete, download]) {
    assert.match(source, /readCookie\(request\.headers\.get\("cookie"\), SESSION_COOKIE\)/);
    assert.match(source, /Cache-Control": "private, no-store/);
    assert.doesNotMatch(source, /companyId|roleId|actorId|storageKey|access_token/);
  }
  assert.match(issue, /Object\.keys\(value\)\.sort\(\)\.join\(","\) !== expected\.join\(","\)/);
  assert.match(followUp, /supersedesMinutesRef/);
  assert.match(upload, /entries\.length !== 1 \|\| entries\[0\]\?\.\[0\] !== "file"/);
  assert.match(
    download,
    /downloadSiteMeetingActionEvidence\(handle, contractId, meetingMinutesId, actionId, fileVersionId\)/,
  );
  assert.match(download, /"Cache-Control": "private, no-store, max-age=0"/);
  assert.match(download, /"X-Content-Type-Options": "nosniff"/);
  assert.match(complete, /completionEvidenceFileVersionIds/);
  assert.match(detail, /siteMeetingMinutes\(handle, \{ contractId, meetingMinutesId \}\)/);
  assert.match(history, /siteMeetingMinutesHistory\(handle, \{ contractId \}\)/);
  assert.match(history, /Cache-Control": "private, no-store/);
  assert.doesNotMatch(history, /companyId|roleId|actorId|storageKey|access_token/);
});

test("meeting-minutes dashboard localizes projected actions and reopens persisted safe history", async () => {
  const [source, localeSource] = await Promise.all([readFile(dashboard, "utf8"), readFile(locale, "utf8")]);
  assert.match(source, /dashboardMessages\[locale\]\.siteMeetingMinutes/);
  assert.match(source, /dir=\{locale === "ar" \? "rtl" : "ltr"\}/);
  assert.match(source, /lang=\{locale\}/);
  assert.match(source, /copy\[action\.state\]/);
  assert.match(source, /useUnsavedDashboardNavigation\(copy\.leaveUnsavedConfirm\)/);
  assert.match(source, /navigation\.markDirty\("site-meeting-minutes-draft"\)/);
  assert.match(source, /navigation\.markDirty\(`site-meeting-action-\$\{action\.ref\.recordId\}`\)/);
  assert.match(source, /navigation\.clearDirty\("site-meeting-minutes-draft"\)/);
  assert.match(source, /navigation\.clearDirty\(`site-meeting-action-\$\{action\.ref\.recordId\}`\)/);
  assert.match(source, /issueDraftLocked/);
  assert.match(source, /issue-record:\$\{contractId\}/);
  assert.match(source, /catch \{\s*setMessage\(copy\.issueInterrupted\);\s*\} finally \{\s*setBusy\(false\);/);
  assert.match(source, /catch \{\s*setMessage\(copy\.evidenceFailed\);\s*\} finally \{\s*setBusy\(false\);/);
  assert.match(source, /catch \{\s*setMessage\(copy\.completionFailed\);\s*\} finally \{\s*setBusy\(false\);/);
  const copyKeys = [
    "title",
    "description",
    "unsavedChanges",
    "leaveUnsavedConfirm",
    "meetingType",
    "meetingDate",
    "attendees",
    "agenda",
    "decisionActionsSummary",
    "decisionActionsDescription",
    "decisions",
    "actions",
    "filesSignaturesSummary",
    "filesSignaturesDescription",
    "issuedFiles",
    "requiredSignatures",
    "followUp",
    "issue",
    "issueFollowUp",
    "saving",
    "invalid",
    "issued",
    "followUpIssued",
    "issueForbidden",
    "issueFailed",
    "issueInterrupted",
    "recordUnavailable",
    "recordLoadFailed",
    "historyTitle",
    "historyDescription",
    "historyLoading",
    "historyEmpty",
    "historyUnavailable",
    "historyLoadFailed",
    "issuedAtLabel",
    "recordTitle",
    "recordDecisions",
    "actionStatus",
    "actionOwnerLabel",
    "actionDueLabel",
    "open",
    "completed",
    "completionDateLabel",
    "completionEvidenceCount",
    "uploadEvidence",
    "recordCompletion",
    "evidenceRecorded",
    "actionUnavailable",
    "evidenceFailed",
    "completionRecorded",
    "ownerOnly",
    "completionFailed",
  ];
  const dictionaryBlocks = [
    ...localeSource.matchAll(/siteMeetingMinutes: \{([\s\S]*?)\n\s{4}\},\n\s{4}siteNcrWorkflow/g),
  ].map(([, block]) => block);
  assert.equal(dictionaryBlocks.length, 2, "English and Arabic meeting-minutes dictionaries should exist");
  for (const key of copyKeys) {
    if (key !== "open" && key !== "completed") assert.match(source, new RegExp(`copy\\.${key}`));
    assert.ok(dictionaryBlocks.every((block) => new RegExp(`^      ${key}:`, "m").test(block)));
  }
  assert.match(source, /historyPath/);
  assert.match(source, /loadHistory/);
  assert.match(source, /historyStatus === "loading"/);
  assert.match(source, /historyStatus === "inaccessible"/);
  assert.match(source, /historyStatus === "unavailable"/);
  assert.match(source, /response\.status === 401 \|\| response\.status === 403 \|\| response\.status === 404/);
  assert.match(source, /meetingMinutesId=/);
  assert.match(source, /completionEvidenceFileVersionIds/);
  assert.match(source, /SiteEvidencePreview/);
  assert.match(source, /site-meeting-minutes/);
  assert.match(source, /blueprint-csrf/);
  assert.doesNotMatch(source, /sample|fixture|legal signature|notification|payment|account options/i);
});

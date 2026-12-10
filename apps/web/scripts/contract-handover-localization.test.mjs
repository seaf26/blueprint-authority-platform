import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const localeFile = new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url);
const pageFile = new URL(
  "../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/handover/page.tsx",
  import.meta.url,
);
const panelFile = new URL(
  "../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/handover/site-handover-panel.tsx",
  import.meta.url,
);

const requiredPanelCopy = [
  "contractStatus",
  "siteStatus",
  "contractActive",
  "baselinePending",
  "handoverVersion",
  "signatureCount",
  "supportingEvidence",
  "noEvidence",
  "attachmentRequired",
  "attachmentReadOnly",
  "requiredParties",
  "revisionTitle",
  "noHandoverTitle",
  "createInactive",
  "missingEligibleSigners",
  "signAttachmentRequired",
  "signBlocked",
  "notDesignatedSigner",
  "alreadySigned",
  "createDenied",
  "createSuccess",
  "attachmentDenied",
  "attachmentSuccess",
  "attachmentConflict",
  "attachmentInvalid",
  "attachmentUnconfirmed",
  "revisionDenied",
  "revisionSuccess",
  "revisionConflict",
  "revisionIncomplete",
];

const requiredPreviewCopy = [
  "previewFile",
  "closePreview",
  "openOrDownloadFile",
  "previewLoading",
  "previewUnsupported",
  "previewFailed",
];

function panelSection(source, locale) {
  const localeStart = source.indexOf(`  ${locale}: {`);
  assert.notEqual(localeStart, -1, `expected ${locale} messages`);
  const handoverStart = source.indexOf("        panel: {", localeStart);
  const handoverEnd = source.indexOf("        fieldDrawings:", handoverStart);
  assert.ok(handoverStart >= 0 && handoverEnd > handoverStart, `expected ${locale} handover panel dictionary`);
  return source.slice(handoverStart, handoverEnd);
}

function handoverSection(source, locale) {
  const localeStart = source.indexOf(`  ${locale}: {`);
  assert.notEqual(localeStart, -1, `expected ${locale} messages`);
  const handoverStart = source.indexOf("      handover: {", localeStart);
  const handoverEnd = source.indexOf("      siteInspectionSla: {", handoverStart);
  assert.ok(handoverStart >= 0 && handoverEnd > handoverStart, `expected ${locale} handover messages`);
  return source.slice(handoverStart, handoverEnd);
}

test("contract handover panel has complete English and Arabic copy", async () => {
  const [locale, page, panel] = await Promise.all([
    readFile(localeFile, "utf8"),
    readFile(pageFile, "utf8"),
    readFile(panelFile, "utf8"),
  ]);

  for (const language of ["en", "ar"]) {
    const messages = panelSection(locale, language);
    for (const key of requiredPanelCopy) assert.match(messages, new RegExp(`\\b${key}:`));
    const handoverMessages = handoverSection(locale, language);
    assert.match(handoverMessages, /metadataTitle:/);
    assert.match(handoverMessages, /metadataDescription:/);
    for (const [, key] of panel.matchAll(/\bcopy\.([A-Za-z_]\w*)/g)) {
      assert.match(handoverMessages, new RegExp(`\\b${key}:`), `missing ${language} handover copy: ${key}`);
    }
    for (const [, key] of page.matchAll(/\bcopy\.([A-Za-z_]\w*)/g)) {
      assert.match(handoverMessages, new RegExp(`\\b${key}:`), `missing ${language} page copy: ${key}`);
    }
    const previewStart = handoverMessages.indexOf("attachmentPreview: {");
    const previewEnd = handoverMessages.indexOf("          },", previewStart);
    assert.ok(previewStart >= 0 && previewEnd > previewStart, `missing ${language} attachment preview copy`);
    const previewMessages = handoverMessages.slice(previewStart, previewEnd);
    for (const key of requiredPreviewCopy) {
      assert.match(previewMessages, new RegExp(`\\b${key}:`), `missing ${language} preview copy: ${key}`);
    }
    assert.match(handoverMessages, /fieldDocumentsDenied:/);
    assert.match(handoverMessages, /fieldDocumentsUnavailable:/);
  }

  assert.match(page, /lang=\{locale\}/);
  assert.match(page, /generateMetadata/);
  assert.match(page, /dir=\{locale === "ar" \? "rtl" : "ltr"\}/);
  assert.match(page, /copy=\{copy\.panel\}/);
  assert.match(page, /permittedProjectDetails\(handle, projectId\)/);
  assert.match(page, /project\.project\.settings\.timezone/);
  assert.match(page, /timeZone=\{timeZone\}/);
  assert.match(panel, /locale === "ar" \? "ar-EG" : "en-US"/);
  assert.match(panel, /function localDateTime\(value: string, locale: "en" \| "ar", timeZone: string\)/);
  assert.match(panel, /function localDate\(/);
  assert.match(panel, /localDate\(handover\.inspectionDate, locale\)/);
  assert.match(panel, /new Intl\.NumberFormat/);
  assert.match(panel, /signCopy\.button/);
  assert.match(panel, /message \? \([\s\S]*?role="status"/);
  assert.match(panel, /label=\{copy\.effectiveDate\}/);
  assert.doesNotMatch(panel, /label=\{copy\.handoverDate\}/);
  assert.match(panel, /<bdi dir="ltr">\{attachment\.mediaType\}<\/bdi>/);
  // 10 Dec 2026: IDs show as a short reference (full ID on hover), still left-to-right.
  assert.match(panel, /<ShortRef id=\{attachment\.fileVersionId\} \/>/);
  assert.match(panel, /localDateTime\(attachment\.recordedAt, locale, timeZone\)/);
  // Owner decision 2026-12-01: sign-off is an in-app confirmation of the exact handover version, using the pinned command and version.
  assert.match(panel, /async function signHandover\(/);
  assert.match(panel, /site-handovers\/\$\{encodeURIComponent\(handover\.id\)\}\/sign/);
  assert.match(panel, /expectedHandoverVersion: handover\.businessVersion/);
  assert.match(panel, /<bdi dir="auto">\{value\}<\/bdi>/);
  assert.match(page, /new Intl\.NumberFormat/);
  assert.match(page, /<bdi dir="ltr">\{document\.fileVersionId\.slice\(0, 8\)\}<\/bdi>/);
  assert.match(page, /fieldDocuments\.status === "denied" \? \(/);
  assert.match(page, /copy\.fieldDocumentsDenied/);
  assert.match(page, /copy\.fieldDocumentsUnavailable/);
  assert.doesNotMatch(panel, /<CardTitle>Contract status<\/CardTitle>|>No handover has been recorded</);
  assert.doesNotMatch(panel, /set(?:Create)?Message\("(?:Refresh|The |Your |Only |Complete|A correction|Site access)/);
});

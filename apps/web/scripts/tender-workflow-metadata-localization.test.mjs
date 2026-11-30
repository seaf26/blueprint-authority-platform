import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const localeFile = new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url);
const tendersPage = new URL("../src/app/(main)/dashboard/tenders/page.tsx", import.meta.url);
const addendaPage = new URL("../src/app/(main)/dashboard/tenders/[tenderId]/addenda/page.tsx", import.meta.url);
const documentsPage = new URL("../src/app/(main)/dashboard/tenders/[tenderId]/documents/page.tsx", import.meta.url);
const evaluationPage = new URL("../src/app/(main)/dashboard/tenders/[tenderId]/evaluation/page.tsx", import.meta.url);
const recommendationPage = new URL("../src/app/(main)/dashboard/tenders/[tenderId]/evaluation/recommendation/page.tsx", import.meta.url);

test("active Tender workflow metadata uses EN/AR dictionary copy", async () => {
  const [locale, tenders, addenda, documents, evaluation, recommendation] = await Promise.all([
    readFile(localeFile, "utf8"),
    readFile(tendersPage, "utf8"),
    readFile(addendaPage, "utf8"),
    readFile(documentsPage, "utf8"),
    readFile(evaluationPage, "utf8"),
    readFile(recommendationPage, "utf8"),
  ]);
  assert.match(locale, /myTenders: "My Tenders"/);
  assert.match(locale, /myTenders: "مناقصاتي"/);
  assert.match(locale, /addendaTitle: "Tender addenda"/);
  assert.match(locale, /addendaTitle: "ملاحق المناقصة"/);
  assert.match(tenders, /export async function generateMetadata/);
  assert.match(tenders, /description: copy\.myRegistrationsIntro/);
  assert.match(tenders, /dashboardMessages\[locale\]\.nav\.myTenders/);
  assert.match(addenda, /export async function generateMetadata/);
  assert.match(addenda, /dashboardMessages\[locale\]\.workspace\.documents/);
  assert.match(addenda, /description: copy\.addendaDescription/);
  assert.match(addenda, /tenderAddendumWorkspace\(handle, tenderId\)/);
  assert.match(addenda, /permittedProjectDetails\(handle, result\.workspace\.projectId\)/);
  assert.match(documents, /issuedTenderDocuments\(handle, tenderId\)/);
  assert.match(documents, /permittedProjectDetails\(handle, result\.package\.projectId\)/);
  assert.match(evaluation, /tenderEvaluationQueue\(handle, tenderId\)/);
  assert.match(evaluation, /permittedProjectDetails\(handle, result\.queue\.projectId\)/);
  // The award recommendation is deferred: its page renders localized copy only and reads no Tender data.
  assert.doesNotMatch(recommendation, /tenderEvaluationQueue|permittedProjectDetails/);
  assert.match(recommendation, /title: copy\.recommendationPageTitle/);
  assert.match(recommendation, /\{copy\.recommendationDeferred\}/);
  assert.doesNotMatch(tenders, /title: "My Tenders \| Blueprint Authority"/);
  assert.doesNotMatch(addenda, /title: "Tender addenda \| Blueprint Authority"/);
});

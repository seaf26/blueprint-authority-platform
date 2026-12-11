import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

// Owner request 11 Dec 2026 (UX plan step 1): Home shortcuts open the page where the work is done, the consultant
// project director has a way in to bidder questions, and Site pages open the chosen contract.
const source = (path) => readFile(new URL(`../src/${path}`, import.meta.url), "utf8");

test("Home evaluator rows open the evaluator's own review pages", async () => {
  const shared = await source("app/(main)/dashboard/_home/load-shared.ts");
  assert.match(shared, /\/dashboard\/tenders\/\$\{encodeURIComponent\(id\)\}\/evaluation`/);
  assert.match(shared, /\/dashboard\/tenders\/\$\{encodeURIComponent\(id\)\}\/evaluation\/technical`/);
  assert.doesNotMatch(shared, /\/prequalification`/, "the prequalification page is the bidder's, not the evaluator's");
});

test("transmittals to receive open the Review page, CEO decisions open the revision", async () => {
  const consultant = await source("app/(main)/dashboard/_home/load-consultant.ts");
  assert.doesNotMatch(consultant, /design\/transmittals`/);
  const owner = await source("app/(main)/dashboard/_home/load-owner.ts");
  assert.match(owner, /design\/drawings\/\$\{encodeURIComponent\(item\.drawingId\)\}\/revisions#revision-/);
});

test("the project director reaches bidder questions from Home and from the project's Tender card", async () => {
  const consultant = await source("app/(main)/dashboard/_home/load-consultant.ts");
  assert.match(consultant, /myTenderClarificationsToAnswer\(handle\)/);
  assert.match(consultant, /\/documents\?projectId=.*#clarifications/);
  const overview = await source("app/(main)/dashboard/projects/[projectId]/page.tsx");
  assert.match(overview, /questionTenders\.map/);
  const documents = await source("app/(main)/dashboard/tenders/[tenderId]/documents/page.tsx");
  assert.match(documents, /<Card id="clarifications"/);
  const api = await readFile(new URL("../../api/routes/api.php", import.meta.url), "utf8");
  assert.match(api, /tenders\/my-clarifications-to-answer/);
  for (const text of ["Bidder questions to answer", "أسئلة المتقدمين بانتظار الرد"]) {
    assert.ok((await source("lib/i18n/role-home-copy.ts")).includes(text));
  }
});

test("every Site page fills in the chosen or only contract instead of stopping", async () => {
  const layout = await source("app/(main)/dashboard/site/layout.tsx");
  assert.match(layout, /<SiteFollowsChosenContract \/>/);
  const follow = await source("app/(main)/dashboard/site/site-follows-chosen-contract.tsx");
  assert.match(follow, /soleContractOf\(body\?\.data\?\.contracts\)/);
  assert.match(follow, /router\.replace\(/);
});

// UX plan step 2 (11 Dec 2026): payment claims waiting on a person show on Home, and every row has a link.
test("Home lists payment claims to certify or approve, read with the person's own access", async () => {
  const payments = await source("app/(main)/dashboard/_home/load-payments.ts");
  for (const read of ["pendingQsIpcClaims", "pendingReIpcClaims", "pendingOwnerIpcClaims"])
    assert.match(payments, new RegExp(read));
  assert.match(payments, /\/contracts\/\$\{encodeURIComponent\(contract\.contractId\)\}\/payments`/);
  const page = await source("app/(main)/dashboard/page.tsx");
  assert.match(page, /loadPaymentGroups\(handle, locale, paymentContracts\)/);
  const copy = await source("lib/i18n/role-home-copy.ts");
  for (const text of ["Payment claims to approve", "مستخلصات للموافقة"]) assert.ok(copy.includes(text));
});

test("rows past the first twelve open below the list instead of showing only a count", async () => {
  const home = await source("app/(main)/dashboard/_home/role-home.tsx");
  assert.match(home, /<WaitingList locale=\{locale\} rows=\{rows\.slice\(WAITING_CAP\)\} \/>/);
});

test("Home lists contracts to sign, programmes to review, payments to record and letters of award", async () => {
  const tasks = await source("app/(main)/dashboard/_home/load-contract-tasks.ts");
  // The API decides: signer role with no blockers, can_review, canVerifyInstallment, a letter still "issued".
  assert.match(tasks, /viewer\?\.role === "owner-ceo" \|\| viewer\?\.role === "contractor-director"/);
  assert.match(tasks, /blockers\?\.length === 0 && !signed/);
  assert.match(tasks, /programme_status === "Submitted" && record\(plan\.capabilities\)\?\.can_review === true/);
  assert.match(tasks, /canVerifyInstallment !== true/);
  assert.match(tasks, /state !== "issued"/);
  const page = await source("app/(main)/dashboard/page.tsx");
  assert.match(page, /loadContractTaskGroups\(handle, locale, homeContracts, kind === "contractor"\)/);
  const copy = await source("lib/i18n/role-home-copy.ts");
  for (const text of ["Contracts to sign", "عقود للتوقيع", "Letters of award to answer", "مدفوعات للتسجيل"])
    assert.ok(copy.includes(text), text);
});

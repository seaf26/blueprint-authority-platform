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

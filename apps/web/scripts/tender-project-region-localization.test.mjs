import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);
const source = (path) => readFile(new URL(path, root), "utf8");

test("Tender status uses only its scoped project context for locale and deadline formatting", async () => {
  const [browsePage, documentsPage, page, hub, parser, declarations] = await Promise.all([
    source("src/app/(main)/dashboard/tenders/browse/page.tsx"),
    source("src/app/(main)/dashboard/tenders/[tenderId]/documents/page.tsx"),
    source("src/app/(main)/dashboard/tenders/[tenderId]/status/page.tsx"),
    source("src/app/(main)/dashboard/tenders/[tenderId]/status/owner-tender-hub.tsx"),
    source("src/server/auth/dashboard-data.mjs"),
    source("src/server/auth/dashboard-data.d.mts"),
  ]);
  assert.match(browsePage, /permittedProjectDetails\(handle, projectId\)/);
  assert.match(browsePage, /formatDate\(opportunity\.bidDeadline, projectLocale, timeZone\)/);
  assert.match(documentsPage, /permittedProjectDetails\(handle, result\.package\.projectId\)/);
  assert.match(documentsPage, /formatProjectDateTime\(result\.package\.issuedAt, locale, timeZone\)/);
  assert.match(page, /permittedProjectDetails\(handle, workspace\.projectId\)/);
  assert.match(page, /timeZone=\{timeZone\}/);
  assert.match(hub, /formatProjectDateTime\(value, locale, timeZone\)/);
  assert.match(hub, /status\.deadlines\.prequalification[\s\S]*?status\.deadlines\.bid[\s\S]*?status\.deadlines\.opening/);
  assert.match(parser, /!UUID_PATTERN\.test\(item\.projectId \?\? ""\)/);
  assert.match(declarations, /audience: "owner";\s+packageId: string;\s+projectId: string;/);
});

test("Tender qualification, technical review, and opening pages use project locale and timezone", async () => {
  const [contractorQualificationPage, contractorQualificationUi, qualificationPage, qualificationUi, technicalPage, technicalUi, bidActions, clarificationInbox, helper] = await Promise.all([
    source("src/app/(main)/dashboard/tenders/[tenderId]/prequalification/page.tsx"),
    source("src/app/(main)/dashboard/tenders/[tenderId]/prequalification/workspace.tsx"),
    source("src/app/(main)/dashboard/tenders/[tenderId]/evaluation/page.tsx"),
    source("src/app/(main)/dashboard/tenders/[tenderId]/evaluation/tender-review-workspace.tsx"),
    source("src/app/(main)/dashboard/tenders/[tenderId]/evaluation/technical/page.tsx"),
    source("src/app/(main)/dashboard/tenders/[tenderId]/evaluation/technical/technical-review-workspace.tsx"),
    source("src/app/(main)/dashboard/tenders/[tenderId]/documents/tender-bid-actions.tsx"),
    source("src/app/(main)/dashboard/tenders/[tenderId]/documents/tender-committee-clarification-inbox.tsx"),
    source("src/lib/i18n/project-date.ts"),
  ]);
  assert.match(contractorQualificationPage, /permittedProjectDetails\(handle, result\.workspace\.projectId\)/);
  assert.match(contractorQualificationUi, /formatProjectDateTime\(workspace\.deadlines\.initial, locale, timeZone\)/);
  assert.match(contractorQualificationUi, /projectDateInputValue\(timeZone\)/);
  assert.match(qualificationPage, /permittedProjectDetails\(handle, result\.queue\.projectId\)/);
  assert.match(qualificationUi, /formatProjectDateTime\(submission\.submittedAt, locale, timeZone\)/);
  assert.match(qualificationUi, /formatProjectDate\(item\.expiresAt, locale, timeZone\)/);
  assert.match(technicalPage, /permittedProjectDetails\(handle, review\.workspace\.projectId\)/);
  assert.match(technicalUi, /formatProjectDateTime\(request\.requestedAt, locale, timeZone\)/);
  assert.match(bidActions, /formatProjectDateTime\(receipt\.serverReceivedAt, locale, timeZone\)/);
  assert.match(clarificationInbox, /formatProjectDateTime\(request\.requestedAt, locale, timeZone\)/);
  assert.match(helper, /catch/);
});

test("Tender opening list and committee workspace use authorized project region settings", async () => {
  const [listPage, workspacePage] = await Promise.all([
    source("src/app/(main)/dashboard/tenders/openings/page.tsx"),
    source("src/app/(main)/dashboard/tenders/[tenderId]/opening/page.tsx"),
  ]);
  assert.match(listPage, /permittedProjectDetails\(handle, opening\.projectId\)/);
  assert.match(listPage, /formatProjectDateTime\(opening\.openingAt, opening\.locale, opening\.timeZone \?\? "UTC"\)/);
  assert.match(workspacePage, /permittedProjectDetails\(handle, workspace\.projectId\)/);
  assert.match(workspacePage, /formatProjectDateTime\(workspace\.configuration\.openingAt, projectLocale, projectTimeZone\)/);
});

test("Contractor registration and Owner prequalification queues use project region settings", async () => {
  const [registrationsPage, evaluationsPage] = await Promise.all([
    source("src/app/(main)/dashboard/tenders/page.tsx"),
    source("src/app/(main)/dashboard/tenders/review/page.tsx"),
  ]);
  assert.match(registrationsPage, /permittedProjectDetails\(handle, registration\.projectId\)/);
  assert.match(registrationsPage, /formatProjectDateTime\(registration\.initialDeadline, registration\.locale, registration\.timeZone \?\? "UTC"\)/);
  assert.match(evaluationsPage, /permittedProjectDetails\(handle, tender\.projectId\)/);
  assert.match(evaluationsPage, /formatProjectDateTime\(tender\.initialDeadline, tender\.locale, tender\.timeZone \?\? "UTC"\)/);
});

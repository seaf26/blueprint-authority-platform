import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const localizedNumberSources = [
  "../src/app/(main)/dashboard/site/site-command-center.tsx",
  "../src/app/(main)/dashboard/site/site-meeting-minutes.tsx",
  "../src/app/(main)/dashboard/site/site-ncr-workflow.tsx",
  "../src/app/(main)/dashboard/site/site-rfi-history.tsx",
  "../src/app/(main)/dashboard/site/site-rfi-response-queue.tsx",
  "../src/app/(main)/dashboard/site/site-rfi-routing-queue.tsx",
  "../src/app/(main)/dashboard/site/inspections/[inspectionId]/page.tsx",
  "../src/app/(main)/dashboard/tenders/[tenderId]/documents/tender-document-actions.tsx",
  "../src/app/(main)/dashboard/tenders/[tenderId]/documents/tender-committee-clarification-inbox.tsx",
  "../src/app/(main)/dashboard/tenders/[tenderId]/evaluation/configure/configure-evaluation.tsx",
  "../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/penalty-candidates/page.tsx",
  "../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/contractor-ipc-quantity-disputes.tsx",
  "../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/owner-ipc-quantity-disputes.tsx",
  "../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/re-ipc-quantity-disputes.tsx",
  "../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/owner-ipc-instruction-queue.tsx",
  "../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/qs-ipc-certification-queue.tsx",
  "../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/re-ipc-certification-queue.tsx",
];

test("active localized dashboard counts use Arabic-Indic formatting in Arabic", async () => {
  for (const path of localizedNumberSources) {
    const source = await readFile(new URL(path, import.meta.url), "utf8");
    assert.match(
      source,
      /new Intl\.NumberFormat\(locale === "ar" \? "ar-EG" : "en-(?:GB|US)"\)/,
      `${path} should format displayed numbers using the active locale`,
    );
  }
});

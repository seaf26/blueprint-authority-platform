import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const workspace = new URL(
  "../src/app/(main)/dashboard/tenders/[tenderId]/prequalification/workspace.tsx",
  import.meta.url,
);
const publication = new URL(
  "../src/app/(main)/dashboard/projects/[projectId]/tenders/new/tender-publication-form.tsx",
  import.meta.url,
);
const dashboardData = new URL("../src/server/auth/dashboard-data.mjs", import.meta.url);
const locale = new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url);
const manifest = new URL("../package.json", import.meta.url);

test("Tender publication freezes one boolean expiry policy for every submitted evidence category", async () => {
  const source = await readFile(publication, "utf8");
  assert.match(source, /requiredEvidenceExpiry: Object\.fromEntries\(kinds\.map\(\(kind\) => \[kind, draft\.expiry\[kind\] === true\]\)\)/);
  assert.match(source, /update\(\{ expiry: \{ \.\.\.draft\.expiry, \[kind\]: event\.target\.checked \} \}\)/);
});

test("Contractor prequalification blocks no-date versions only when that category requires expiry", async () => {
  const source = await readFile(workspace, "utf8");
  assert.match(source, /!requirement\.expiryRequired \|\| item\.expiresAt !== null/);
  assert.match(source, /requirement\.expiryRequired && version\.expiresAt === null/);
  assert.match(source, /required=\{uploadRequiresExpiry\}/);
  assert.match(source, /requirement\.expiryRequired \? copy\.expiryRequired : copy\.expiryOptional/);
});

test("dashboard parsing and forwarding retain the per-category expiry fact", async () => {
  const source = await readFile(dashboardData, "utf8");
  assert.match(source, /typeof requirement\.expiry_required !== "boolean"/);
  assert.match(source, /expiryRequired: requirement\.expiry_required/);
  assert.match(source, /required_evidence_expiry: input\.requiredEvidenceExpiry/);
});

test("expiry requirements are explained in English and Arabic and included in the bulk web batch", async () => {
  const [localeSource, manifestSource] = await Promise.all([readFile(locale, "utf8"), readFile(manifest, "utf8")]);
  assert.match(localeSource, /Evidence categories that require an expiry date/);
  assert.match(localeSource, /فئات الأدلة التي تتطلب تاريخ انتهاء/);
  assert.match(localeSource, /expiryOptional: "expiry date optional"/);
  assert.match(localeSource, /expiryOptional: "تاريخ الانتهاء اختياري"/);
  const workspaceCopies = [...localeSource.matchAll(/prequalificationWorkspace: \{([\s\S]*?)\n    \},/g)];
  assert.match(workspaceCopies[0]?.[1] ?? "", /expiryOptional: "expiry date optional"/);
  assert.match(workspaceCopies[1]?.[1] ?? "", /expiryOptional: "تاريخ الانتهاء اختياري"/);
  assert.match(manifestSource, /node --test scripts\/\*\.test\.mjs/);
});

test("prequalification evidence selection and upload drafts use shared unsaved-navigation protection", async () => {
  const [source, localeSource] = await Promise.all([readFile(workspace, "utf8"), readFile(locale, "utf8")]);
  assert.match(source, /useUnsavedDashboardNavigation\(copy\.leaveUnsavedConfirm\)/);
  assert.match(source, /markDirty\(dirtyKey\)/);
  assert.match(source, /clearDirty\(dirtyKey\)/);
  assert.match(source, /copy\.unsavedChanges/);
  assert.match(localeSource, /unsavedChanges: "Your evidence selection or upload has not been submitted for review\."/);
  assert.match(localeSource, /unsavedChanges: "لم يُرسل اختيار الأدلة أو رفعها للمراجعة بعد\."/);
});

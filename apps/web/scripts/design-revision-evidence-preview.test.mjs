import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../src/", import.meta.url);
const pageFile = new URL(
  "app/(main)/dashboard/projects/[projectId]/design/drawings/[drawingId]/revisions/page.tsx",
  root,
);
const previewFile = new URL(
  "app/(main)/dashboard/projects/[projectId]/design/drawings/[drawingId]/revisions/evidence-preview.tsx",
  root,
);
const comparisonFile = new URL(
  "app/(main)/dashboard/projects/[projectId]/design/drawings/[drawingId]/revisions/revision-comparison.tsx",
  root,
);
const sameOriginRouteFile = new URL(
  "app/api/design/projects/[projectId]/drawings/[drawingId]/revisions/[revisionId]/evidence/route.ts",
  root,
);
const bffFile = new URL("server/auth/bff.ts", root);
const coreFile = new URL("server/auth/dashboard-data.mjs", root);
const localeFile = new URL("lib/i18n/dashboard-locale.ts", root);

test("attached Design revision rows use the exact tuple stream and retain download", async () => {
  const [page, preview, route, bff, core] = await Promise.all([
    readFile(pageFile, "utf8"),
    readFile(previewFile, "utf8"),
    readFile(sameOriginRouteFile, "utf8"),
    readFile(bffFile, "utf8"),
    readFile(coreFile, "utf8"),
  ]);

  assert.match(page, /revision\.fileVersionId\s*\?\s*\(/);
  assert.match(page, /revisionId=\{revision\.revisionId\}/);
  assert.match(page, /revisionStatusLabel=\{statusLabel\}/);
  assert.match(page, /submitted: copy\.submitted/);
  assert.match(page, /frozen: copy\.frozen/);
  assert.match(core, /\["awaiting_evidence", "draft", "submitted", "pending-ceo-approval", "approved", "rejected", "frozen"\]/);
  assert.match(preview, /\/revisions\/\$\{encodeURIComponent\(revisionId\)\}\/evidence/);
  assert.match(preview, /readBoundedPrivateFilePreview\(response\)/);
  assert.match(preview, /href=\{downloadUrl\}/);
  assert.match(route, /export async function GET/);
  assert.match(route, /downloadDesignRevisionEvidence\(sessionHandle, projectId, drawingId, revisionId\)/);
  assert.match(route, /Content-Type.*application\/octet-stream/);
  assert.match(route, /Cache-Control.*private, no-store, max-age=0/);
  assert.match(route, /Content-Disposition.*attachment; filename=design-revision-evidence/);
  assert.match(bff, /\/api\/v1\/projects\/\$\{encodeURIComponent\(project\)\}\/design\/drawings\/\$\{encodeURIComponent\(drawing\)\}\/revisions\/\$\{encodeURIComponent\(revision\)\}\/evidence/);
  assert.match(core, /downloadDesignDrawingRevisionEvidence[\s\S]*?requestDesignDrawingRevisionEvidence/);
  assert.match(core, /!\[projectId, drawingId, revisionId\]\.every\(\(id\) => UUID_PATTERN\.test/);
  assert.match(route, /downloadDesignRevisionEvidence\(sessionHandle, projectId, drawingId, revisionId\)/);
  assert.match(route, /new Response\(result\.response\.body/);
  assert.doesNotMatch(route, /NextResponse\.json\(result\.response|JSON\.stringify\(result\.response/);
  const uploadForm = await readFile(new URL("app/(main)/dashboard/projects/[projectId]/design/drawings/[drawingId]/revisions/evidence-upload-form.tsx", root), "utf8");
  assert.match(uploadForm, /useUnsavedDashboardNavigation\(copy\.leaveUnsavedConfirm\)/);
  assert.match(uploadForm, /markDirty\(dirtyKey\)/);
  assert.match(uploadForm, /clearDirty\(dirtyKey\)/);
  assert.match(uploadForm, /copy\.unsavedChanges/);
});

test("Design revision comparison opens two exact revision previews side by side", async () => {
  const [page, comparison, preview, locale] = await Promise.all([
    readFile(pageFile, "utf8"),
    readFile(comparisonFile, "utf8"),
    readFile(previewFile, "utf8"),
    readFile(localeFile, "utf8"),
  ]);

  assert.match(page, /<DesignRevisionComparison[^>]*revisions=\{result\.revisions\}/);
  assert.match(comparison, /fileVersionId !== null/);
  assert.match(preview, /revisions\/\$\{encodeURIComponent\(revisionId\)\}\/evidence/);
  assert.doesNotMatch(comparison, /fileVersionId\}\//);
  assert.match(comparison, /lg:grid-cols-2/);
  assert.match(comparison, /Choose two different revisions|compareChooseDistinct/);
  assert.match(comparison, /previewGroupId=\{groupId\}/);
  assert.match(preview, /groupId === previewGroupId/);
  assert.match(preview, /instanceId: previewInstanceId, groupId: previewGroupId \?\? null/);
  assert.match(locale, /compareTitle: "Compare revisions"/);
  assert.match(locale, /compareTitle: "مقارنة المراجعات"/);
  assert.match(locale, /compareNeedsTwo:/);
  assert.match(locale, /compareChooseDistinct:/);
});

test("Design evidence preview stays bounded, localized, cancelable, and stale-safe", async () => {
  const [preview, locale] = await Promise.all([readFile(previewFile, "utf8"), readFile(localeFile, "utf8")]);

  assert.match(preview, /pendingRequest\.current\?\.abort\(\)/);
  assert.match(preview, /URL\.revokeObjectURL/);
  assert.match(preview, /currentRequest !== requestNumber\.current/);
  assert.match(preview, /response\.status === 503[\s\S]*?status: "unavailable"/);
  assert.match(preview, /\[401, 403, 404\]\.includes\(response\.status\)[\s\S]*?status: "access-changed"/);
  assert.match(preview, /<iframe[\s\S]*?referrerPolicy="no-referrer"[\s\S]*?title=/);
  assert.match(preview, /dir="auto"/);
  assert.match(preview, /<Badge variant="secondary">\{revisionStatusLabel\}<\/Badge>/);
  assert.match(preview, /lang=\{locale\} dir=\{locale === "ar" \? "rtl" : "ltr"\}/);
  assert.match(locale, /preview: "Preview evidence"/);
  assert.match(locale, /preview: "معاينة الإثبات"/);
  assert.match(locale, /previewUnsupported:/);
  assert.match(locale, /previewUnavailable: "This evidence source is temporarily unavailable/);
  assert.match(locale, /previewAccessChanged: "This evidence preview is no longer available/);
  assert.match(locale, /submitted: "Submitted for review"/);
  assert.match(locale, /frozen: "Frozen in an issued package"/);
  assert.match(locale, /previewFailed:/);
  assert.match(locale, /previewUnavailable: "مصدر ملف الإثبات غير متاح مؤقتًا/);
  assert.match(locale, /previewAccessChanged: "لم تعد معاينة ملف الإثبات متاحة/);
  assert.match(locale, /submitted: "مُرسلة للمراجعة"/);
  assert.match(locale, /frozen: "مجمّدة ضمن حزمة صادرة"/);
});

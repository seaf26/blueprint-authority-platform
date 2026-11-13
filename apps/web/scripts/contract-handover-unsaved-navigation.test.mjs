import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("Contract handover create, revision, and attachment drafts use the shared navigation guard", () => {
  const panel = read("../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/handover/site-handover-panel.tsx");
  const locale = read("../src/lib/i18n/dashboard-locale.ts");

  assert.match(panel, /useUnsavedDashboardNavigation\(copy\.leaveUnsavedConfirm\)/);
  assert.match(panel, /markDirty\("handover:create"\)/);
  assert.match(panel, /clearDirty\("handover:create"\)/);
  assert.match(panel, /markDirty\("handover:revision"\)/);
  assert.match(panel, /clearDirty\("handover:revision"\)/);
  assert.match(panel, /markDirty\("handover:attachment"\)/);
  assert.match(panel, /clearDirty\("handover:attachment"\)/);
  assert.match(panel, /role="status">\{copy\.unsavedStatus\}/);
  assert.match(panel, /revisionCommandId\.current = ""/);
  assert.match(locale, /Leave this page and discard the unsubmitted handover, revision, or evidence upload\?/);
  assert.match(locale, /هل تريد مغادرة الصفحة والتخلص من محضر التسليم أو المراجعة أو رفع المستند غير المرسل؟/);
});

test("Contract handover drafts clear only after a confirmed matching server result", () => {
  const panel = read("../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/handover/site-handover-panel.tsx");
  const create = panel.slice(panel.indexOf("async function create("), panel.indexOf("async function uploadAttachment("));
  const upload = panel.slice(panel.indexOf("async function uploadAttachment("), panel.indexOf("async function revise("));
  const revise = panel.slice(panel.indexOf("async function revise("), panel.indexOf("let signoffContent"));

  assert.ok(create.indexOf('body?.status !== "created"') < create.indexOf('clearDirty("handover:create")'));
  assert.ok(upload.indexOf('body?.status !== "uploaded"') < upload.indexOf('clearDirty("handover:attachment")'));
  assert.ok(revise.indexOf('body?.status !== "revised"') < revise.indexOf('clearDirty("handover:revision")'));
  assert.match(create, /createCommandId\.current = ""/);
  assert.match(upload, /attachmentCommandId\.current = ""/);
  assert.match(revise, /revisionCommandId\.current = ""/);
});

test("Contract handover attachment input clears only after a confirmed upload", () => {
  const panel = read("../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/handover/site-handover-panel.tsx");
  const upload = panel.slice(panel.indexOf("async function uploadAttachment("), panel.indexOf("async function revise("));

  assert.match(panel, /const attachmentFileInputRef = useRef<HTMLInputElement>\(null\)/);
  assert.match(panel, /id="handover-attachment"\s+ref=\{attachmentFileInputRef\}/);
  assert.ok(upload.indexOf('body?.status !== "uploaded"') < upload.indexOf('attachmentFileInputRef.current.value = ""'));
  assert.match(upload, /setAttachmentFile\(null\);\s*if \(attachmentFileInputRef\.current\) attachmentFileInputRef\.current\.value = "";/);
  const failedResponse = upload.slice(
    upload.indexOf('if (!response.ok || body?.status !== "uploaded")'),
    upload.indexOf("attachmentCommandId.current = \"\";"),
  );
  assert.match(failedResponse, /setMessage\(errors\[body\?\.status\] \?\? copy\.attachmentFailed\);\s*return;/);
  assert.doesNotMatch(failedResponse, /setAttachmentFile\(null\)/);
  assert.doesNotMatch(failedResponse, /attachmentFileInputRef\.current\.value = ""/);

  const confirmedSuccess = upload.slice(
    upload.indexOf('attachmentCommandId.current = "";'),
    upload.indexOf("setMessage(copy.attachmentSuccess)"),
  );
  assert.match(
    confirmedSuccess,
    /setAttachmentFile\(null\);\s*if \(attachmentFileInputRef\.current\) attachmentFileInputRef\.current\.value = "";\s*clearDirty\("handover:attachment"\);/,
  );

  const thrownOutcome = upload.slice(upload.indexOf("} catch {"), upload.indexOf("} finally {"));
  assert.match(thrownOutcome, /setMessage\(copy\.attachmentUnconfirmed\);/);
  assert.doesNotMatch(thrownOutcome, /setAttachmentFile\(null\)/);
  assert.doesNotMatch(thrownOutcome, /attachmentFileInputRef\.current\.value = ""/);
});

test("editing each handover draft rotates only its matching command identity", () => {
  const panel = read("../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/handover/site-handover-panel.tsx");

  const createFields = [
    "inspectionDate",
    "effectiveDate",
    "designatedOwnerProjectManagerId",
    "designatedContractorSiteManagerId",
  ];
  for (const field of createFields) {
    assert.match(
      panel,
      new RegExp(`createCommandId\\.current = "";\\s*markDirty\\("handover:create"\\);\\s*setCreateFields\\(\\(fields\\) => \\(\\{ \\.\\.\\.fields, ${field}: value \\}\\)\\)`),
      `editing ${field} must rotate the create command identity before updating the draft`,
    );
  }
  assert.match(
    panel,
    /createCommandId\.current = "";\s*markDirty\("handover:create"\);\s*setCreateFields\(\(fields\) => \(\{ \.\.\.fields, \[field\]: value \}\)\)/,
    "editing create narrative fields must rotate the create command identity",
  );

  for (const field of ["inspectionDate", "effectiveDate", "siteConditions", "constraints", "observations"]) {
    assert.match(
      panel,
      new RegExp(`revisionCommandId\\.current = "";\\s*markDirty\\("handover:revision"\\);\\s*setRevisionFields\\(\\(fields\\) => \\(\\{ \\.\\.\\.fields, ${field}: event\\.currentTarget\\.value \\}\\)\\)`),
      `editing ${field} must rotate the revision command identity before updating the draft`,
    );
  }

  assert.match(
    panel,
    /setAttachmentFile\(file\);\s*attachmentCommandId\.current = "";\s*if \(file\) markDirty\("handover:attachment"\);\s*else clearDirty\("handover:attachment"\);/,
    "selecting or clearing an attachment must rotate and update only its own draft state",
  );
});

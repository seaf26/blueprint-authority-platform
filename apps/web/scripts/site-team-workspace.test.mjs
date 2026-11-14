import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const localeFile = new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url);
const workspaceFile = new URL(
  "../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/team/site-team-workspace.tsx",
  import.meta.url,
);
const pageFile = new URL(
  "../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/team/page.tsx",
  import.meta.url,
);

test("Site team workspace supports English and Arabic localized copy", async () => {
  const locale = await readFile(localeFile, "utf8");
  const page = await readFile(pageFile, "utf8");
  const workspace = await readFile(workspaceFile, "utf8");

  assert.match(locale, /siteTeam:\s*\{/);
  assert.match(locale, /en:\s*\{[\s\S]*?siteTeam:\s*\{/);
  assert.match(locale, /ar:\s*\{[\s\S]*?siteTeam:\s*\{/);
  assert.match(page, /resolveDashboardLocale/);
  assert.match(page, /locale=\{locale\}/);
  assert.match(page, /dir=\{locale === "ar" \? "rtl" : "ltr"\}/);
  assert.match(page, /siteTeamContractSummary\(handle, contractId\)/);
  assert.match(workspace, /dashboardMessages\[locale\]\.siteTeam/);
  assert.match(workspace, /copy\.commencementGate/);
  assert.match(workspace, /copy\.changeReplacement/);
  assert.match(workspace, /<p dir="auto" className="text-sm">\{item\.reason\}<\/p>/);
});

test("Consultant CV preview stays in the authenticated page and does not open a new tab", async () => {
  const workspace = await readFile(workspaceFile, "utf8");
  const downloadRoute = await readFile(
    new URL("../src/app/api/contracts/[contractId]/site-team-changes/[changeId]/cv/route.ts", import.meta.url),
    "utf8",
  );

  assert.match(workspace, /DialogContent/);
  assert.match(workspace, /dir=\{locale === "ar" \? "rtl" : "ltr"\}/);
  assert.match(workspace, /aria-label=\{copy\.closePreview\}/);
  assert.match(workspace, /<iframe[\s\S]*src=\{cvPreview\.url\}/);
  assert.match(workspace, /URL\.createObjectURL/);
  assert.match(workspace, /URL\.revokeObjectURL/);
  assert.doesNotMatch(workspace, /target="_blank"/);
  assert.match(downloadRoute, /downloadSiteTeamCv\(handle, contractId, changeId\)/);
  assert.match(downloadRoute, /Cache-Control.*private, no-store/);
});

test("Site team UI reports proposal and decision states accessibly", async () => {
  const workspace = await readFile(workspaceFile, "utf8");
  assert.match(workspace, /aria-live="polite"/);
  assert.match(workspace, /copy\.statePending/);
  assert.match(workspace, /copy\.stateApproved/);
  assert.match(workspace, /copy\.stateRejected/);
  const focusEffect = workspace.match(
    /useEffect\(\(\) => \{\s*if \(state !== "ready" \|\| items\.length === 0\) return;[\s\S]*?\}, \[items, state\]\);/,
  )?.[0];
  assert.ok(focusEffect, "fragment focus effect remains tied to the loaded queue");
  const focusCallback = focusEffect.slice(
    focusEffect.indexOf("requestAnimationFrame"),
    focusEffect.indexOf("return () =>"),
  );
  assert.ok(focusCallback, "fragment focus is deferred to an animation frame");
  assert.match(focusEffect, /if \(!match \|\| focusedChangeTarget\.current === match\[1\]\) return;/);
  assert.match(focusEffect, /return \(\) => window\.cancelAnimationFrame\(frame\);/);
  assert.match(focusCallback, /target\.scrollIntoView\(\{ behavior: "auto", block: "center" \}\)/);
  assert.match(focusCallback, /target\.focus\(\{ preventScroll: true \}\)/);
  assert.ok(
    focusCallback.indexOf("target.focus({ preventScroll: true })") <
      focusCallback.indexOf("focusedChangeTarget.current = match[1]"),
    "a canceled frame does not consume the target, and a completed focus is handled once",
  );
  assert.match(workspace, /id=\{`site-team-change-\$\{item\.id\}`\} tabIndex=\{-1\}/);
});

test("contractor can choose an existing current member as the replacement target", async () => {
  const workspace = await readFile(workspaceFile, "utf8");
  const bff = await readFile(new URL("../src/server/auth/bff.ts", import.meta.url), "utf8");
  const route = await readFile(
    new URL("../src/app/api/contracts/[contractId]/site-team-changes/route.ts", import.meta.url),
    "utf8",
  );
  assert.match(workspace, /currentTeam/);
  assert.match(workspace, /changeType === "replacement"/);
  assert.match(workspace, /replacesMemberId/);
  assert.match(workspace, /<option key=\{member\.member_id\} value=\{member\.member_id\} dir="auto">/);
  assert.match(workspace, /copy\.professionalBody/);
  assert.match(workspace, /copy\.projectExperience/);
  assert.match(workspace, /<CardTitle className="text-base"><bdi dir="auto">\{member\.name\}<\/bdi><\/CardTitle>/);
  assert.match(workspace, /<bdi dir="auto">\{member\.role\}<\/bdi>/);
  assert.match(bff, /current_team\?: unknown/);
  assert.match(bff, /currentTeam: currentTeam as SiteTeamRosterMember\[\]/);
  assert.match(bff, /replaces_member_id: input\.replacesMemberId/);
  assert.match(
    route,
    /changeType,commandId,cvFileVersionId,cvVersion,memberId,name,reason,replacesMemberId,role,teamVersion/,
  );
});

test("team proposal and Consultant review drafts are protected until confirmed", async () => {
  const [workspace, locale] = await Promise.all([readFile(workspaceFile, "utf8"), readFile(localeFile, "utf8")]);
  assert.match(workspace, /useUnsavedDashboardNavigation\(copy\.leaveUnsavedConfirm\)/);
  assert.match(workspace, /onChange=\{\(\) => markDirty\("site-team:proposal"\)\}/);
  assert.match(workspace, /clearDirty\("site-team:proposal"\)/);
  assert.match(workspace, /markDirty\(`site-team:review:\$\{item\.id\}`\)/);
  assert.match(workspace, /clearDirty\(`site-team:review:\$\{item\.id\}`\)/);
  assert.match(workspace, /reviewAttempts\.current\.get\(fingerprint\) \?\? crypto\.randomUUID\(\)/);
  assert.match(workspace, /commandId,\s*teamVersion: item\.team_version/);
  assert.match(workspace, /reviewAttempts\.current\.delete\(fingerprint\)/);
  assert.match(workspace, /const pendingReviewIdsRef = useRef\(new Set<string>\(\)\)/);
  assert.match(workspace, /if \(pendingReviewIdsRef\.current\.has\(item\.id\)\) return;/);
  assert.match(workspace, /disabled=\{pendingReviewIds\.has\(item\.id\)\}/);
  assert.match(workspace, /const submittedReason = reviewReasonsRef\.current\[item\.id\] \?\? ""/);
  assert.match(workspace, /reviewReasonsRef\.current\[item\.id\] === submittedReason/);
  assert.match(workspace, /reviewReasonsRef\.current = \{ \.\.\.reviewReasonsRef\.current, \[item\.id\]: event\.target\.value \}/);
  assert.doesNotMatch(workspace, /const actionPending = useRef\(false\)/);
  assert.match(workspace, /onChange=\{\(event\) => \{\s*fileSelectionAttempt\.current \+= 1;\s*attempt\.current = null;\s*setFile\(event\.target\.files\?\.\[0\] \?\? null\);/);
  assert.match(workspace, /fileSelectionAttempt\.current \+= 1;\s*attempt\.current = null;/);
  assert.match(workspace, /const fingerprint = JSON\.stringify\(\[\s*fileSelectionAttempt\.current,/);
  assert.match(workspace, /if \(!attempt\.current \|\| attempt\.current\.fingerprint !== fingerprint\)\s*attempt\.current = \{\s*fingerprint,\s*memberId: crypto\.randomUUID\(\),\s*uploadCommandId: crypto\.randomUUID\(\),\s*requestCommandId: crypto\.randomUUID\(\),\s*\};/);
  assert.match(workspace, /const memberId = attempt\.current\.memberId/);
  assert.match(workspace, /upload\.set\("commandId", attempt\.current\.uploadCommandId\)/);
  assert.match(workspace, /commandId: attempt\.current\.requestCommandId/);
  assert.match(workspace, /role="status">\{copy\.unsavedStatus\}/);
  assert.match(locale, /Leave this page and discard the unsubmitted team change or review reason\?/);
  assert.match(locale, /هل تريد مغادرة الصفحة والتخلص من طلب تغيير الفريق أو سبب المراجعة غير المرسل؟/);
});

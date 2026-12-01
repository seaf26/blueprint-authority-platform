import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const form = readFileSync(new URL("../src/app/(main)/dashboard/access/access-grant-form.tsx", import.meta.url), "utf8");
const maintenanceForm = readFileSync(new URL("../src/app/(main)/dashboard/access/access-grant-maintenance-form.tsx", import.meta.url), "utf8");
const workspace = readFileSync(new URL("../src/app/(main)/dashboard/access/access-administration-workspace.tsx", import.meta.url), "utf8");
const route = readFileSync(new URL("../src/app/api/access-grants/route.ts", import.meta.url), "utf8");
const managedRoute = readFileSync(new URL("../src/app/api/access-grants/managed/route.ts", import.meta.url), "utf8");
const narrowRoute = readFileSync(new URL("../src/app/api/access-grants/[grantId]/narrow/route.ts", import.meta.url), "utf8");
const revokeRoute = readFileSync(new URL("../src/app/api/access-grants/[grantId]/revoke/route.ts", import.meta.url), "utf8");
const page = readFileSync(new URL("../src/app/(main)/dashboard/access/page.tsx", import.meta.url), "utf8");
const sidebar = readFileSync(new URL("../src/navigation/sidebar/sidebar-items.ts", import.meta.url), "utf8");
const locale = readFileSync(new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url), "utf8");
const apiReader = readFileSync(new URL("../../api/app/Modules/IdentityAccess/Services/ReadManageableScopedAccessGrants.php", import.meta.url), "utf8");
const apiController = readFileSync(new URL("../../api/app/Modules/IdentityAccess/Http/Controllers/ReadManageableScopedAccessGrantsController.php", import.meta.url), "utf8");

test("Access grant UI submits exact manual scope and delegates authorization to the API", () => {
  // Company administrators of any customer company type may use it (owner decision 2026-12-01); the API decides.
  assert.match(page, /\["Owner", "Consultant", "Contractor"\]\.includes\(type\)/);
  assert.match(sidebar, /url: "\/dashboard\/access"[\s\S]*?visibleForCompanyTypes: \["Owner", "Consultant", "Contractor"\]/);
  assert.match(route, /requestHasTrustedOrigin/);
  assert.match(route, /requestHasValidCsrf/);
  assert.match(route, /expectedScopeKeys/);
  assert.match(form, /permissionIds/);
  assert.match(form, /crypto\.randomUUID\(\)/);
  assert.match(form, /outcomeUncertain/);
  assert.match(form, /useUnsavedDashboardNavigation\(copy\.leaveUnsavedConfirm\)/);
  assert.match(form, /onChange=\{\(\) => markDirty\(draftKey\)\}/);
  assert.match(form, /clearDirty\(draftKey\)/);
  assert.match(form, /<fieldset disabled=\{pending \|\| uncertain\} className="contents">/);
  assert.match(form, /role="status">\{copy\.unsavedStatus\}/);
  assert.doesNotMatch(form, /target account directory|list all accounts/i);
  assert.match(maintenanceForm, /expectedRecordVersion/);
  assert.match(maintenanceForm, /useUnsavedDashboardNavigation\(copy\.leaveMaintenanceConfirm\)/);
  assert.match(maintenanceForm, /markDirty\(draftKey\)/);
  assert.match(maintenanceForm, /clearDirty\(draftKey\)/);
  assert.match(maintenanceForm, /<fieldset disabled=\{pending \|\| uncertain \|\| refreshingList\} className="contents">/);
  assert.match(maintenanceForm, /window\.confirm\(copy\.replaceMaintenanceDraftConfirm\)/);
  assert.match(maintenanceForm, /formRef\.current\?\.reset\(\)/);
  assert.match(maintenanceForm, /disabled=\{pending \|\| uncertain \|\| refreshingList \|\| loadingMore\}/);
  assert.match(maintenanceForm, /if \(!nextCursor \|\| loadingMore \|\| refreshingList \|\| pending \|\| uncertain\) return/);
  assert.match(form, /onGrantIssued/);
  assert.match(workspace, /setIssuedGrant/);
  assert.match(maintenanceForm, /issuedGrant\.recordVersion/);
  assert.match(maintenanceForm, /Intl\.DateTimeFormat/);
  assert.match(maintenanceForm, /grant\.scope\.kind/);
  assert.match(maintenanceForm, /window\.confirm\(copy\.confirmRevoke\)/);
  assert.match(maintenanceForm, /const refreshManagedGrants = useCallback\(async/);
  assert.match(maintenanceForm, /refreshManagedGrants\(issuedGrant\.grantId\)/);
  assert.match(maintenanceForm, /await refreshManagedGrants\(grantId\)/);
  assert.match(maintenanceForm, /setGrants\(\[\]\)[\s\S]*setListUnavailable\(true\)/);
  assert.match(maintenanceForm, /if \(selected\) setExpectedRecordVersion\(String\(selected\.recordVersion\)\)/);
  assert.match(maintenanceForm, /response\.status === 409\) \{[\s\S]*await refreshManagedGrants\(grantId\)/);
  assert.match(maintenanceForm, /cache: "no-store"/);
  assert.match(narrowRoute, /expectedRecordVersion/);
  assert.match(revokeRoute, /expectedRecordVersion/);
  assert.match(managedRoute, /requestHasTrustedOrigin/);
  assert.match(managedRoute, /Cache-Control.*private, no-store/);
  assert.match(apiReader, /authorizeManageExistingGrant/);
  assert.match(apiReader, /candidateForActiveDelegatedTupleAfter/);
  assert.match(apiReader, /PAGE_SIZE = 50/);
  assert.match(apiController, /valid after cursor/);
});

test("denied grant maintenance preserves the selected target, version, and dirty draft", () => {
  const denialBranch = maintenanceForm.match(/} else if \(\[401, 403, 404\]\.includes\(response\.status\)\) \{([\s\S]*?)\n\s*} else if \(response\.status === 409\)/)?.[1] ?? "";

  assert.ok(denialBranch, "expected a dedicated 401/403/404 denial branch");
  assert.match(denialBranch, /setGrants\(\[\]\)/);
  assert.match(denialBranch, /setNextCursor\(null\)/);
  assert.match(denialBranch, /setListUnavailable\(true\)/);
  assert.match(denialBranch, /setMessage\(response\.status === 401 \? copy\.sessionExpired : copy\.requestDenied\)/);
  assert.doesNotMatch(denialBranch, /setGrantId|setExpectedRecordVersion/);
  assert.doesNotMatch(denialBranch, /clearDirty|setDraftDirty\(false\)/);
});

test("grant-management form and safety messages are localized in English and Arabic", () => {
  assert.match(locale, /accessAdministration: \{/);
  assert.match(locale, /يتحقق الخادم من الحساب المستهدف/);
  assert.match(locale, /التفويضات التي يمكنك إدارتها/);
  assert.match(locale, /الطلب غير صالح/);
  assert.match(locale, /Leave this page and discard the unsubmitted access grant details\?/);
  assert.match(locale, /هل تريد مغادرة الصفحة والتخلص من تفاصيل تفويض الوصول غير المرسلة؟/);
  assert.match(locale, /Leave this page and discard the unsaved grant change\?/);
  assert.match(locale, /هل تريد مغادرة الصفحة والتخلص من تغيير التفويض غير المحفوظ؟/);
  assert.match(locale, /تقليص تفويض معروف أو إلغاؤه/);
  assert.match(form, /lang|locale/);
  assert.match(form, /aria-live="polite"/);
});

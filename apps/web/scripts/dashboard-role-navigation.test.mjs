import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  isDashboardNavRouteActive,
  isPathWithinHref,
} from "../src/navigation/sidebar/path-match.mjs";

const root = new URL("../src/", import.meta.url);
const source = (path) => readFile(new URL(path, root), "utf8");

test("sidebar and command search share company-type and current role-permission filtered navigation", async () => {
  const [items, sidebar, search, layout, parser, sharedSidebar, navMain] = await Promise.all([
    source("navigation/sidebar/sidebar-items.ts"),
    source("app/(main)/dashboard/_components/sidebar/app-sidebar.tsx"),
    source("app/(main)/dashboard/_components/header/search-dialog.tsx"),
    source("app/(main)/dashboard/layout.tsx"),
    source("server/auth/dashboard-data.mjs"),
    source("components/ui/sidebar.tsx"),
    source("app/(main)/dashboard/_components/sidebar/nav-main.tsx"),
  ]);

  assert.match(items, /accessGrants: readonly NavAccessGrant\[\] = \[\]/);
  assert.match(items, /visibleForCompanyTypes\.some\(\(type\) => companyTypes\.includes\(type\)\)/);
  assert.match(items, /item\.visibleForGrants\.some\(\(requirement\)/);
  assert.match(items, /grant\.roleId === requirement\.roleId/);
  assert.match(items, /grant\.permissionIds\.includes\(requirement\.permissionId\)/);
  assert.match(items, /"tenders"[\s\S]*?visibleForCompanyTypes: \["Contractor"\]/);
  assert.match(items, /"tenders"[\s\S]*?roleId: "contractor-contracts-manager", permissionId: "tender\.register"/);
  assert.match(items, /"browse-tenders"[\s\S]*?roleId: "contractor-contracts-manager", permissionId: "tender\.register"/);
  assert.match(items, /"tender-reviews"[\s\S]*?visibleForCompanyTypes: \["Owner", "Client"\]/);
  assert.match(items, /"tender-technical-reviews"[\s\S]*?visibleForCompanyTypes: \["Owner", "Client", "Consultant"\]/);
  assert.match(items, /"tender-setup"[\s\S]*?visibleForCompanyTypes: \["Platform"\]/);
  assert.match(items, /"tender-setup"[\s\S]*?roleId: "platform-tender-operations", permissionId: "tender\.setup\.manage"/);
  assert.match(items, /"tender-reviews"[\s\S]*?roleId: "owner-technical-evaluator", permissionId: "tender\.prequalification\.evaluate"/);
  assert.match(items, /"tender-technical-reviews"[\s\S]*?roleId: "design-project-director", permissionId: "tender\.evaluation\.score"/);
  assert.match(items, /"tender-openings"[\s\S]*?roleId: "owner-tender-committee-chair", permissionId: "tender\.opening\.attend"/);
  // Owner pick 10 Dec 2026 ("one menu"): the person's own work and company pages are always listed; the chosen
  // project's route sits between them.
  assert.match(sidebar, /const items = sidebarItemsFor\(locale, companyTypes, accessGrants, context\)\.map\(/);
  assert.match(sidebar, /<NavMain\s+items=\{items\}\s+project=\{/);
  assert.match(sidebar, /const context = useWorkContext\(\);/);
  assert.match(search, /sidebarItemsFor\(locale, companyTypes, accessGrants\)/);
  assert.match(layout, /companyTypes=\{account\.customer\.companyTypes\}/);
  assert.match(layout, /currentAccessGrants\(sessionHandle\)/);
  assert.match(layout, /accessGrants=\{accessGrants\}/);
  assert.match(layout, /const accessGrants =\s*access\.status === "ready"\s*\? access\.grants\.map\(\(\{ roleId, permissionIds \}\) => \(\{ roleId, permissionIds \}\)\)\s*: \[\]/);
  assert.match(parser, /permissionIds: \[\.\.\.item\.permissionIds\]/);
  assert.match(parser, /roleId: item\.roleId/);
  assert.match(parser, /companyTypes: \[\.\.\.new Set\(item\.company_types\)\]/);
  assert.match(sidebar, /side=\{locale === "ar" \? "right" : "left"\}/);
  assert.match(layout, /className="-ms-1"/);
  assert.match(sharedSidebar, /text-start/);
  assert.match(sharedSidebar, /menu-action\]\/menu-item:pe-8/);
  assert.match(sharedSidebar, /absolute end-1/);
  assert.match(navMain, /ChevronRight className="ms-auto[^"]*rtl:-scale-x-100[^"]*group-data-\[state=open\]\/collapsible:rotate-90/);
  assert.match(navMain, /aria-current=\{isActive \? "page" : undefined\}/);
  assert.match(navMain, /aria-current=\{isSubItemActive\(subItem\.url\) \? "page" : undefined\}/);
  assert.match(navMain, /return isPathWithinHref\(path, url\)/);
  assert.equal((navMain.match(/isPathWithinHref\(path, sub\.url\)/g) ?? []).length, 2);
  const dropdownProps = navMain.match(/interface NavDropdownItemProps \{([^}]*)\}/)?.[1] ?? "";
  const collapsibleProps = navMain.match(/interface NavCollapsibleItemProps \{([^}]*)\}/)?.[1] ?? "";
  assert.doesNotMatch(dropdownProps, /routePath/);
  assert.doesNotMatch(collapsibleProps, /routePath/);
  assert.match(navMain, /defaultOpen=\{isSubmenuOpen\(item\)\}/);
  assert.match(navMain, /<Collapsible asChild open=\{open\} onOpenChange=\{setOpen\}/);
  assert.match(navMain, /React\.useEffect\(\(\) => \{\s*setOpen\(defaultOpen\);\s*\}, \[defaultOpen\]\)/);
  const locales = await source("lib/i18n/dashboard-locale.ts");
  assert.match(locales, /deniedDescription:\s*"This view is available to Owner or Consultant accounts with a current scoped technical review grant and, for Consultant reviewers, the design-project-director role\."/);
  assert.match(locales, /deniedDescription:\s*"هذه الشاشة متاحة لحسابات المالك أو الاستشاري التي تملك منحة تقييم فني سارية ومحددة النطاق، ويشترط للاستشاري دور مدير المشروع التصميمي\."/);
});

test("submenu links remain current on nested routes without matching sibling prefixes", () => {
  assert.equal(isPathWithinHref("/dashboard/projects/123", "/dashboard/projects"), true);
  assert.equal(isPathWithinHref("/dashboard/projects-archive", "/dashboard/projects"), false);
  assert.equal(isPathWithinHref("/dashboard/projects///?tab=active", "/dashboard/projects/"), true);
  assert.equal(isPathWithinHref("/dashboard/projects", "/"), false);
  assert.equal(isPathWithinHref("/", "/"), true);
});

test("dashboard route aliases use path boundaries instead of partial prefixes", () => {
  assert.equal(isDashboardNavRouteActive("site-command-center", "/dashboard/site/projects/123"), true);
  assert.equal(isDashboardNavRouteActive("site-command-center", "/dashboard/site-archive"), false);
  assert.equal(isDashboardNavRouteActive("tender-setup", "/dashboard/projects/123/tenders/new/details"), true);
  assert.equal(isDashboardNavRouteActive("tender-setup", "/dashboard/projects/123/tenders/new-draft"), false);
  assert.equal(isDashboardNavRouteActive("tender-reviews", "/dashboard/tenders/123/prequalification/review"), true);
  assert.equal(isDashboardNavRouteActive("tender-reviews", "/dashboard/tenders/123/prequalification-old"), false);
  assert.equal(isDashboardNavRouteActive("tender-technical-reviews", "/dashboard/tenders/123/evaluation"), true);
  assert.equal(isDashboardNavRouteActive("tender-technical-reviews", "/dashboard/tenders/123/evaluation-archive"), false);
  assert.equal(isDashboardNavRouteActive("tender-openings", "/dashboard/tenders/123/opening/record"), true);
  assert.equal(isDashboardNavRouteActive("tender-openings", "/dashboard/tenders/123/opening-notes"), false);
});

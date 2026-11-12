import assert from "node:assert/strict";
import test from "node:test";

import { dashboardRouteRedirect, isTemplateDashboardRoute } from "../src/dashboard-route-boundary.mjs";

const templateRouteRoots = [
  "academy",
  "calendar",
  "chat",
  "coming-soon",
  "crm",
  "crm-v1",
  "default-v1",
  "ecommerce",
  "file-manager",
  "finance",
  "finance-v1",
  "infrastructure",
  "invoice",
  "kanban",
  "logistics",
  "mail",
  "patient-monitoring",
  "productivity",
  "products",
  "profile",
  "roles",
  "tasks",
  "users",
];

test("blocks every known template dashboard route family", () => {
  for (const routeRoot of templateRouteRoots) {
    assert.equal(isTemplateDashboardRoute(`/dashboard/${routeRoot}`), true, routeRoot);
    assert.equal(isTemplateDashboardRoute(`/dashboard/${routeRoot}/nested-page`), true, `${routeRoot} descendant`);
  }
});

test("preserves implemented dashboard route families", () => {
  for (const pathname of [
    "/dashboard",
    "/dashboard/default",
    "/dashboard/billing",
    "/dashboard/projects/project-123",
    "/dashboard/site/inspections/inspection-123",
    "/dashboard/tenders/tender-123/evaluation",
  ]) {
    assert.equal(isTemplateDashboardRoute(pathname), false, pathname);
  }
});

test("matches complete first path segments only", () => {
  for (const pathname of [
    "/dashboard/userspace",
    "/dashboard/finance-report",
    "/dashboard/site",
    "/dashboard/projects",
  ]) {
    assert.equal(isTemplateDashboardRoute(pathname), false, pathname);
  }
});

test("leaves unknown dashboard paths for the existing not-found route", () => {
  assert.equal(isTemplateDashboardRoute("/dashboard/not-a-product-route"), false);
});

test("redirects template routes to the project list with a neutral notice", () => {
  assert.equal(
    dashboardRouteRedirect(new URL("https://blueprint.test/dashboard/finance?account=sample"))?.toString(),
    "https://blueprint.test/dashboard/projects?notice=template-route",
  );
  assert.equal(dashboardRouteRedirect(new URL("https://blueprint.test/dashboard/projects/project-123")), null);
  assert.equal(dashboardRouteRedirect(new URL("https://blueprint.test/dashboard/not-a-product-route")), null);
});

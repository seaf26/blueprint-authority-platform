const templateDashboardRouteSegments = new Set([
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
]);

export function isTemplateDashboardRoute(pathname) {
  const [, dashboard, firstSegment] = pathname.split("/");
  return dashboard === "dashboard" && templateDashboardRouteSegments.has(firstSegment);
}

export function dashboardRouteRedirect(url) {
  if (!isTemplateDashboardRoute(url.pathname)) return null;
  return new URL("/dashboard/projects?notice=template-route", url);
}

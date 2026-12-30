function normalizePathname(value) {
  const pathname = value.split(/[?#]/, 1)[0] || "/";
  const withoutTrailingSlashes = pathname.replace(/\/+$/, "");
  return withoutTrailingSlashes || "/";
}

export function isPathWithinHref(currentPathname, href) {
  const currentPath = normalizePathname(currentPathname);
  const hrefPath = normalizePathname(href);

  // A link to a section of a page (#anchor) is a shortcut, never the current page: the address alone cannot tell which section is shown.
  if (href.includes("#")) return false;

  return currentPath === hrefPath || (hrefPath !== "/" && currentPath.startsWith(`${hrefPath}/`));
}

export function isDashboardNavRouteActive(id, pathname) {
  const path = normalizePathname(pathname);

  // One menu (owner pick 10 Dec 2026): Home and Projects are separate entries, and a project's own pages light up
  // that project's stage, so each page marks exactly one entry.
  if (id === "projects") {
    return path === "/dashboard" || path === "/dashboard/default";
  }
  if (id === "projects-list") {
    return path === "/dashboard/projects" || isPathWithinHref(path, "/dashboard/projects/new");
  }
  if (id === "drawings") {
    return /^\/dashboard\/projects\/[^/]+\/design(?:\/|$)/.test(path);
  }
  if (id === "payments") {
    return /^\/dashboard\/projects\/[^/]+\/contracts\/[^/]+\/payments(?:\/|$)/.test(path);
  }
  if (id === "site-command-center") {
    return isPathWithinHref(path, "/dashboard/site");
  }
  if (id === "accounting") {
    return isPathWithinHref(path, "/dashboard/company/accounting");
  }
  if (id === "company-people") {
    return isPathWithinHref(path, "/dashboard/company/people");
  }
  if (id === "company-attendance") {
    return isPathWithinHref(path, "/dashboard/company/attendance");
  }
  if (id === "company-leave") {
    return isPathWithinHref(path, "/dashboard/company/leave");
  }
  if (id === "company-overtime") {
    return isPathWithinHref(path, "/dashboard/company/overtime");
  }
  if (id === "company-loans") {
    return isPathWithinHref(path, "/dashboard/company/loans");
  }
  if (id === "company-workers") {
    return isPathWithinHref(path, "/dashboard/company/workers");
  }
  if (id === "tender-setup") {
    return (
      isPathWithinHref(path, "/dashboard/tenders/setup") ||
      /^\/dashboard\/projects\/[^/]+\/tenders\/new(?:\/|$)/.test(path)
    );
  }
  if (id === "tender-reviews") {
    return (
      isPathWithinHref(path, "/dashboard/tenders/review") ||
      /^\/dashboard\/tenders\/[^/]+\/prequalification(?:\/|$)/.test(path)
    );
  }
  if (id === "tender-technical-reviews") {
    return (
      isPathWithinHref(path, "/dashboard/tenders/technical-review") ||
      /^\/dashboard\/tenders\/[^/]+\/evaluation(?:\/|$)/.test(path)
    );
  }
  if (id === "tender-openings") {
    return (
      isPathWithinHref(path, "/dashboard/tenders/openings") ||
      /^\/dashboard\/tenders\/[^/]+\/opening(?:\/|$)/.test(path)
    );
  }
  return false;
}

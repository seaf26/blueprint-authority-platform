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

  return (
    currentPath === hrefPath ||
    (hrefPath !== "/" && currentPath.startsWith(`${hrefPath}/`))
  );
}

export function isDashboardNavRouteActive(id, pathname) {
  const path = normalizePathname(pathname);

  if (id === "projects") {
    // Overview covers the project list, new project and a project's own page; its workflow pages light up their own entries.
    return (
      path === "/dashboard" ||
      path === "/dashboard/default" ||
      path === "/dashboard/projects" ||
      isPathWithinHref(path, "/dashboard/projects/new") ||
      /^\/dashboard\/projects\/[^/]+$/.test(path)
    );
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

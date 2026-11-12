function normalizePathname(value) {
  const pathname = value.split(/[?#]/, 1)[0] || "/";
  const withoutTrailingSlashes = pathname.replace(/\/+$/, "");
  return withoutTrailingSlashes || "/";
}

export function isPathWithinHref(currentPathname, href) {
  const currentPath = normalizePathname(currentPathname);
  const hrefPath = normalizePathname(href);

  return (
    currentPath === hrefPath ||
    (hrefPath !== "/" && currentPath.startsWith(`${hrefPath}/`))
  );
}

export function isDashboardNavRouteActive(id, pathname) {
  const path = normalizePathname(pathname);

  if (id === "projects") {
    return path === "/dashboard/default" || isPathWithinHref(path, "/dashboard/projects");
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

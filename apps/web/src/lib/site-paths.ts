import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

/**
 * Addresses of the public website. English pages live at the plain address and Arabic ones
 * under /ar, so search engines can find and show each language on its own.
 */
export const PUBLIC_PAGES = ["/", "/features", "/use-cases", "/works-with", "/security", "/plan", "/docs"] as const;

/** A public website address: one of the pages above, or a documentation page under /docs. */
export function isPublicPath(path: string) {
  return (PUBLIC_PAGES as readonly string[]).includes(path) || path.startsWith("/docs/");
}

const ARABIC_PREFIX = "/ar";

/** The address of a public page in the given language. */
export function sitePath(locale: DashboardLocale, path: string) {
  if (locale !== "ar") return path;
  return path === "/" ? ARABIC_PREFIX : `${ARABIC_PREFIX}${path}`;
}

/** The English address behind an Arabic one (/ar/features → /features), or null if it is not one. */
export function englishPathOf(pathname: string): string | null {
  if (pathname === ARABIC_PREFIX || pathname === `${ARABIC_PREFIX}/`) return "/";
  if (!pathname.startsWith(`${ARABIC_PREFIX}/`)) return null;
  const path = pathname.slice(ARABIC_PREFIX.length);
  return isPublicPath(path) ? path : null;
}

/** The same page in the other language, for the language button. */
export function otherLanguagePath(pathname: string, target: DashboardLocale) {
  const english = englishPathOf(pathname) ?? pathname;
  if (!isPublicPath(english)) return null;
  return sitePath(target, english);
}

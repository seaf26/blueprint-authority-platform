import { type NextRequest, NextResponse } from "next/server";

import { englishPathOf, isPublicPath, sitePath } from "@/lib/site-paths";

import { dashboardRouteRedirect } from "./dashboard-route-boundary.mjs";

const LOCALE_COOKIE = "ba_locale";
const YEAR = 60 * 60 * 24 * 365;

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (pathname.startsWith("/dashboard")) {
    const redirectUrl = dashboardRouteRedirect(request.nextUrl);
    if (redirectUrl) return NextResponse.redirect(redirectUrl);
    return NextResponse.next();
  }
  return publicSiteLanguage(request);
}

/**
 * The public website keeps each language at its own address. An /ar page is always shown in
 * Arabic (the page reads the language cookie, so it is set for this request) and the choice is
 * remembered. Someone who chose Arabic and opens an English address is taken to the Arabic one.
 */
function publicSiteLanguage(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const chosen = request.cookies.get(LOCALE_COOKIE)?.value;

  if (englishPathOf(pathname) !== null) {
    request.cookies.set(LOCALE_COOKIE, "ar");
    const headers = new Headers(request.headers);
    headers.set("cookie", request.cookies.toString());
    const response = NextResponse.next({ request: { headers } });
    if (chosen !== "ar") {
      response.cookies.set(LOCALE_COOKIE, "ar", {
        httpOnly: true,
        maxAge: YEAR,
        path: "/",
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
      });
    }
    return response;
  }

  if (chosen === "ar" && isPublicPath(pathname)) {
    const url = request.nextUrl.clone();
    url.pathname = sitePath("ar", pathname);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: [
    "/dashboard/:path*",
    "/",
    "/features",
    "/use-cases",
    "/works-with",
    "/security",
    "/plan",
    "/docs",
    "/docs/:path*",
    "/ar",
    "/ar/:path*",
  ],
};

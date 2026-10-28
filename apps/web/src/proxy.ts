import { NextResponse, type NextRequest } from "next/server";

import { dashboardRouteRedirect } from "./dashboard-route-boundary.mjs";

export function proxy(request: NextRequest) {
  const redirectUrl = dashboardRouteRedirect(request.nextUrl);
  if (redirectUrl) return NextResponse.redirect(redirectUrl);

  return NextResponse.next();
}

export const config = {
  matcher: "/dashboard/:path*",
};

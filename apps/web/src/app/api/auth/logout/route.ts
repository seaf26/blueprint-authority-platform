import { NextResponse } from "next/server";
import { clearedSessionCookies, deleteSession, readCookie, requestHasTrustedOrigin, requestHasValidCsrf, SESSION_COOKIE } from "@/server/auth/bff";

export async function POST(request: Request) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request)) {
    return NextResponse.json({ error: "csrf_failed" }, { status: 403 });
  }

  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (handle) await deleteSession(handle);

  const response = new NextResponse(null, { status: 204 });
  const cookies = clearedSessionCookies();
  response.cookies.set(cookies.session.name, cookies.session.value, cookies.session.options);
  response.cookies.set(cookies.csrf.name, cookies.csrf.value, cookies.csrf.options);

  return response;
}

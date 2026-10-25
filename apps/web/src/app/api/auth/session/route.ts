import { NextResponse } from "next/server";
import { browserSessionPayload, clearedSessionCookies, hasSession, readCookie, SESSION_COOKIE } from "@/server/auth/bff";

export async function GET(request: Request) {
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  const authenticated = Boolean(handle && await hasSession(handle));
  const response = NextResponse.json(browserSessionPayload(authenticated));

  if (!authenticated) {
    const cookies = clearedSessionCookies();
    response.cookies.set(cookies.session.name, cookies.session.value, cookies.session.options);
    response.cookies.set(cookies.csrf.name, cookies.csrf.value, cookies.csrf.options);
  }

  return response;
}

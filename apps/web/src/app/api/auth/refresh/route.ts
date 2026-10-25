import { NextResponse } from "next/server";
import { browserSessionPayload, clearedSessionCookies, deleteSession, getSessionCredentials, readCookie, refreshTokens, requestHasTrustedOrigin, requestHasValidCsrf, rotateSession, SESSION_COOKIE } from "@/server/auth/bff";

function unauthenticatedResponse(): NextResponse {
  const response = NextResponse.json(browserSessionPayload(false), { status: 401 });
  const cookies = clearedSessionCookies();
  response.cookies.set(cookies.session.name, cookies.session.value, cookies.session.options);
  response.cookies.set(cookies.csrf.name, cookies.csrf.value, cookies.csrf.options);

  return response;
}

export async function POST(request: Request) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request)) {
    return NextResponse.json({ error: "csrf_failed" }, { status: 403 });
  }

  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return unauthenticatedResponse();

  const session = await getSessionCredentials(handle);
  if (!session) return unauthenticatedResponse();

  const tokens = await refreshTokens(session.refresh_token);
  if (!tokens || !await rotateSession(handle, session.refresh_token, tokens)) {
    await deleteSession(handle);
    return unauthenticatedResponse();
  }

  return NextResponse.json(browserSessionPayload(true));
}

import { NextResponse } from "next/server";

import {
  changeCurrentPassword,
  clearedSessionCookies,
  deleteSession,
  readCookie,
  requestHasTrustedOrigin,
  requestHasValidCsrf,
  SESSION_COOKIE,
} from "@/server/auth/bff";

function clearSession(response: NextResponse) {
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
  if (!handle) return clearSession(NextResponse.json({ error: "unauthenticated" }, { status: 401 }));

  const body = (await request.json().catch(() => null)) as {
    currentPassword?: unknown;
    newPassword?: unknown;
    confirmPassword?: unknown;
  } | null;
  if (
    !body ||
    typeof body.currentPassword !== "string" ||
    typeof body.newPassword !== "string" ||
    typeof body.confirmPassword !== "string" ||
    body.currentPassword.length > 256 ||
    body.newPassword.length > 256 ||
    body.confirmPassword.length > 256
  ) {
    return NextResponse.json({ error: "password_invalid" }, { status: 422 });
  }

  let outcome: Awaited<ReturnType<typeof changeCurrentPassword>>;
  try {
    outcome = await changeCurrentPassword(handle, body.currentPassword, body.newPassword, body.confirmPassword);
  } catch {
    return NextResponse.json({ error: "unavailable" }, { status: 503 });
  }
  if (outcome === "unauthenticated") {
    return clearSession(NextResponse.json({ error: "unauthenticated" }, { status: 401 }));
  }
  if (outcome === "current_password_invalid") {
    return NextResponse.json({ error: outcome }, { status: 422 });
  }
  if (outcome === "password_invalid") {
    return NextResponse.json({ error: outcome }, { status: 422 });
  }
  if (outcome === "unavailable") {
    return NextResponse.json({ error: outcome }, { status: 503 });
  }

  await deleteSession(handle).catch(() => false);
  return clearSession(NextResponse.json({ changed: true }));
}

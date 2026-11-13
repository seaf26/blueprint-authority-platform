import { NextResponse } from "next/server";

import {
  changeCurrentUserPassword,
  clearedSessionCookies,
  readCookie,
  requestHasTrustedOrigin,
  requestHasValidCsrf,
  SESSION_COOKIE,
} from "@/server/auth/bff";

export async function POST(request: Request) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request)) {
    return NextResponse.json({ status: "invalid" }, { status: 403 });
  }

  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });

  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  }
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  }

  const value = input as Record<string, unknown>;
  if (
    Object.keys(value).length !== 3 ||
    !Object.hasOwn(value, "current_password") ||
    !Object.hasOwn(value, "password") ||
    !Object.hasOwn(value, "password_confirmation") ||
    typeof value.current_password !== "string" ||
    value.current_password.length < 1 ||
    value.current_password.length > 256 ||
    typeof value.password !== "string" ||
    value.password.length < 12 ||
    value.password.length > 256 ||
    typeof value.password_confirmation !== "string" ||
    value.password_confirmation.length < 12 ||
    value.password_confirmation.length > 256 ||
    value.password !== value.password_confirmation
  ) {
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  }

  const result = await changeCurrentUserPassword(handle, {
    current_password: value.current_password,
    password: value.password,
    password_confirmation: value.password_confirmation,
  });
  if (result === "changed") {
    const response = new NextResponse(null, { status: 204 });
    const cookies = clearedSessionCookies();
    response.cookies.set(cookies.session.name, cookies.session.value, cookies.session.options);
    response.cookies.set(cookies.csrf.name, cookies.csrf.value, cookies.csrf.options);
    return response;
  }

  const status = { unauthenticated: 401, invalid: 422, rate_limited: 429, unavailable: 502 }[result];
  return NextResponse.json({ status: result }, { status });
}

import { NextResponse } from "next/server";

import { readCookie, requestHasTrustedOrigin, requestHasValidCsrf, SESSION_COOKIE, setProjectUiLocale } from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Context = { params: Promise<{ projectId: string }> };

export async function PUT(request: Request, { params }: Context) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request))
    return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { projectId } = await params;
  if (!UUID.test(projectId)) return NextResponse.json({ status: "inaccessible" }, { status: 404 });
  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  }
  if (!input || typeof input !== "object" || Array.isArray(input)) return NextResponse.json({ status: "invalid" }, { status: 422 });
  const value = input as Record<string, unknown>;
  if (Object.keys(value).length !== 2 || !Object.hasOwn(value, "expectedSettingsVersion") || !Object.hasOwn(value, "uiLocale") ||
    !Number.isSafeInteger(value.expectedSettingsVersion) || (value.expectedSettingsVersion as number) < 1 ||
    !(value.uiLocale === null || value.uiLocale === "en" || value.uiLocale === "ar"))
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const result = await setProjectUiLocale(handle, projectId, value.expectedSettingsVersion as number, value.uiLocale as "en" | "ar" | null);
  const status = { updated: 200, unauthenticated: 401, inaccessible: 404, denied: 403, conflict: 409, invalid: 422, unavailable: 502 }[result.status];
  return NextResponse.json(result, { status });
}

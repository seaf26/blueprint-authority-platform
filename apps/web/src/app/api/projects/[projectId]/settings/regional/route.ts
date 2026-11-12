import { NextResponse } from "next/server";

import {
  readCookie,
  requestHasTrustedOrigin,
  requestHasValidCsrf,
  SESSION_COOKIE,
  setProjectRegionalSettings,
} from "@/server/auth/bff";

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
  if (
    Object.keys(value).length !== 4
    || !Object.hasOwn(value, "expectedSettingsVersion")
    || !Object.hasOwn(value, "timezone")
    || !Object.hasOwn(value, "currency")
    || !Object.hasOwn(value, "country")
    || !Number.isSafeInteger(value.expectedSettingsVersion)
    || (value.expectedSettingsVersion as number) < 1
    || !(value.timezone === null || (typeof value.timezone === "string" && value.timezone.trim().length > 0))
    || !(value.currency === null || (typeof value.currency === "string" && /^[A-Z]{3}$/.test(value.currency)))
    || !(value.country === null || (typeof value.country === "string" && /^[A-Z]{2}$/.test(value.country)))
  ) return NextResponse.json({ status: "invalid" }, { status: 422 });
  const result = await setProjectRegionalSettings(
    handle,
    projectId,
    value.expectedSettingsVersion as number,
    value.timezone as string | null,
    value.currency as string | null,
    value.country as string | null,
  );
  const status = { updated: 200, unauthenticated: 401, inaccessible: 404, denied: 403, conflict: 409, invalid: 422, unavailable: 502 }[String(result.status)] ?? 502;
  return NextResponse.json(result, { status });
}

import { NextResponse } from "next/server";

import { createProject, readCookie, requestHasTrustedOrigin, requestHasValidCsrf, SESSION_COOKIE } from "@/server/auth/bff";

export async function POST(request: Request) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request))
    return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });

  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  }
  if (!input || typeof input !== "object" || Array.isArray(input))
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const value = input as Record<string, unknown>;
  const key = request.headers.get("Idempotency-Key");
  const allowed = ["label", "uiLocale", "timezone", "currency", "country"];
  if (Object.keys(value).some((field) => !allowed.includes(field)) || !Object.hasOwn(value, "label") || typeof value.label !== "string" ||
      value.label.trim().length < 1 || value.label.trim().length > 160 ||
      !(value.uiLocale === undefined || value.uiLocale === null || value.uiLocale === "en" || value.uiLocale === "ar") ||
      !(value.timezone === undefined || value.timezone === null || (typeof value.timezone === "string" && value.timezone.trim().length > 0)) ||
      !(value.currency === undefined || value.currency === null || (typeof value.currency === "string" && /^[A-Z]{3}$/.test(value.currency))) ||
      !(value.country === undefined || value.country === null || (typeof value.country === "string" && /^[A-Z]{2}$/.test(value.country))) ||
      !key || !/^[A-Za-z0-9._:-]{3,128}$/.test(key))
    return NextResponse.json({ status: "invalid" }, { status: 422 });

  const result = await createProject(handle, {
    label: value.label.trim(),
    uiLocale: value.uiLocale === undefined ? null : value.uiLocale as "en" | "ar" | null,
    timezone: value.timezone === undefined ? null : value.timezone as string | null,
    currency: value.currency === undefined ? null : value.currency as string | null,
    country: value.country === undefined ? null : value.country as string | null,
  }, key);
  const status = { created: 201, replayed: 200, unauthenticated: 401, denied: 403, conflict: 409, invalid: 422, "invalid-country": 422, unavailable: 502 }[result.status] ?? 502;
  return NextResponse.json(result, { status, headers: { "Cache-Control": "private, no-store" } });
}

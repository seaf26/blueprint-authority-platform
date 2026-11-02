import { NextResponse } from "next/server";

import {
  readCookie,
  requestHasTrustedOrigin,
  requestHasValidCsrf,
  SESSION_COOKIE,
  updateSiteNotificationPreferences,
} from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CATEGORIES = ["assigned", "returned", "approved", "overdue"];

export async function PUT(request: Request, { params }: { params: Promise<{ contractId: string }> }) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request))
    return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  const { contractId } = await params;
  const body = await request.json().catch(() => null);
  const mutedCategories = body?.mutedCategories;
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  if (
    !UUID.test(contractId) ||
    !Array.isArray(mutedCategories) ||
    new Set(mutedCategories).size !== mutedCategories.length ||
    !mutedCategories.every((value: unknown): value is string => typeof value === "string" && CATEGORIES.includes(value))
  )
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const result = await updateSiteNotificationPreferences(handle, contractId, mutedCategories);
  const status =
    ({ ready: 200, unauthenticated: 401, denied: 403, inaccessible: 404, unavailable: 502 } as Record<string, number>)[
      result.status
    ] ?? 502;
  return NextResponse.json(result, { status, headers: { "Cache-Control": "private, no-store" } });
}

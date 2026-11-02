import { NextResponse } from "next/server";

import {
  markAllSiteNotificationsRead,
  readCookie,
  requestHasTrustedOrigin,
  requestHasValidCsrf,
  SESSION_COOKIE,
} from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: Request, { params }: { params: Promise<{ contractId: string }> }) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request))
    return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  const { contractId } = await params;
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  if (!UUID.test(contractId) || JSON.stringify(await request.json().catch(() => null)) !== "{}")
    return NextResponse.json({ status: "inaccessible" }, { status: 404 });
  const result = await markAllSiteNotificationsRead(handle, contractId);
  const status =
    ({ ready: 200, unauthenticated: 401, denied: 403, inaccessible: 404, unavailable: 502 } as Record<string, number>)[
      result.status
    ] ?? 502;
  return NextResponse.json(result, { status, headers: { "Cache-Control": "private, no-store" } });
}

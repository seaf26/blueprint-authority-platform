import { NextResponse } from "next/server";

import { readCookie, SESSION_COOKIE, siteNcrs } from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: Request, { params }: { params: Promise<{ contractId: string }> }) {
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { contractId } = await params;
  if (!UUID.test(contractId)) return NextResponse.json({ status: "inaccessible" }, { status: 404 });
  const cursor = new URL(request.url).searchParams.get("cursor");
  if (cursor !== null && (!cursor || cursor.length > 2048)) return NextResponse.json({ status: "unavailable" }, { status: 400 });
  const result = await siteNcrs(handle, contractId, cursor);
  const status = ({ ready: 200, unauthenticated: 401, "invalid-cursor": 400, denied: 403, inaccessible: 404, unavailable: 502 } as Record<string, number>)[result.status] ?? 502;
  return NextResponse.json(result, { status, headers: { "Cache-Control": "private, no-store" } });
}

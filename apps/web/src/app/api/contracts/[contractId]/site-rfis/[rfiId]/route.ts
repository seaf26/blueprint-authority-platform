import { NextResponse } from "next/server";

import { readCookie, readScopedSiteRfi, SESSION_COOKIE } from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(
  request: Request,
  { params }: { params: Promise<{ contractId: string; rfiId: string }> },
) {
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { contractId, rfiId } = await params;
  const projectId = new URL(request.url).searchParams.get("projectId") ?? "";
  if (![contractId, projectId, rfiId].every((value) => UUID.test(value)))
    return NextResponse.json({ status: "inaccessible" }, { status: 404 });
  const result = await readScopedSiteRfi(handle, { projectId, contractId, rfiId });
  const status = ({ ready: 200, unauthenticated: 401, inaccessible: 404, unavailable: 502 } as Record<string, number>)[
    result.status
  ] ?? 502;
  return NextResponse.json(result, { status, headers: { "Cache-Control": "private, no-store" } });
}

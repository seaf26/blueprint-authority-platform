import { NextResponse } from "next/server";

import { readCookie, SESSION_COOKIE, siteGradeDisputeActionHistory } from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(
  request: Request,
  { params }: { params: Promise<{ contractId: string; disputeId: string }> },
) {
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { contractId, disputeId } = await params;
  const projectId = new URL(request.url).searchParams.get("projectId") ?? "";
  if (![projectId, contractId, disputeId].every((id) => UUID.test(id)))
    return NextResponse.json({ status: "inaccessible" }, { status: 404 });
  const result = await siteGradeDisputeActionHistory(handle, { projectId, contractId, disputeId });
  const status =
    ({ ready: 200, unauthenticated: 401, inaccessible: 404, unavailable: 502 } as Record<string, number>)[
      result.status
    ] ?? 502;
  return NextResponse.json(result, { status, headers: { "Cache-Control": "private, no-store" } });
}

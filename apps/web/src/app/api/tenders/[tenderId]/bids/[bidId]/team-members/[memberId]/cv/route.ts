import { NextResponse } from "next/server";

import { downloadTenderBidTeamCv, readCookie, SESSION_COOKIE } from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Context = { params: Promise<{ tenderId: string; bidId: string; memberId: string }> };

export async function GET(request: Request, { params }: Context) {
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { tenderId, bidId, memberId } = await params;
  if (![tenderId, bidId, memberId].every((id) => UUID.test(id)))
    return NextResponse.json({ status: "inaccessible" }, { status: 404 });
  const result = await downloadTenderBidTeamCv(handle, tenderId, bidId, memberId);
  if (result.status !== "ready")
    return NextResponse.json(
      { status: result.status },
      { status: { unauthenticated: 401, denied: 403, inaccessible: 404, unavailable: 502 }[result.status] ?? 502 },
    );
  return new Response(result.response.body, {
    status: 200,
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Disposition": result.response.headers.get("content-disposition") ?? "attachment; filename=team-cv",
      "Cache-Control": "private, no-store, max-age=0",
      Pragma: "no-cache",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

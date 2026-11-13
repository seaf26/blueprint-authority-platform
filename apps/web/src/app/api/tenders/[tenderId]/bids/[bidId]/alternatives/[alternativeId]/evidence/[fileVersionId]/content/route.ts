import { NextResponse } from "next/server";

import { downloadTenderAlternativeEvidence, readCookie, SESSION_COOKIE } from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Context = { params: Promise<{ tenderId: string; bidId: string; alternativeId: string; fileVersionId: string }> };

export async function GET(request: Request, { params }: Context) {
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401, headers: { "Cache-Control": "private, no-store" } });
  const ids = await params;
  if (!Object.values(ids).every((id) => UUID.test(id))) return NextResponse.json({ status: "inaccessible" }, { status: 404 });
  const result = await downloadTenderAlternativeEvidence(handle, ids.tenderId, ids.bidId, ids.alternativeId, ids.fileVersionId);
  if (result.status !== "ready") {
    const status = { unauthenticated: 401, denied: 403, inaccessible: 404, unavailable: 502 }[result.status] ?? 502;
    return NextResponse.json({ status: result.status }, { status, headers: { "Cache-Control": "private, no-store" } });
  }
  return new Response(result.response.body, { status: 200, headers: {
    "Content-Type": result.response.headers.get("content-type") ?? "application/octet-stream",
    "Content-Disposition": result.response.headers.get("content-disposition") ?? "attachment; filename=alternative-evidence",
    "Cache-Control": "private, no-store, max-age=0", Pragma: "no-cache", "X-Content-Type-Options": "nosniff",
  } });
}

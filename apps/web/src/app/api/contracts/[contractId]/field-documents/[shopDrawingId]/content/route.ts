import { NextResponse } from "next/server";

import { downloadCurrentSiteFieldDrawing, readCookie, SESSION_COOKIE } from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Context = { params: Promise<{ contractId: string; shopDrawingId: string }> };

export async function GET(request: Request, { params }: Context) {
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { contractId, shopDrawingId } = await params;
  if (!UUID.test(contractId) || !UUID.test(shopDrawingId))
    return NextResponse.json({ status: "inaccessible" }, { status: 404 });
  const result = await downloadCurrentSiteFieldDrawing(handle, contractId, shopDrawingId);
  if (result.status !== "ready") {
    const status = { unauthenticated: 401, denied: 403, inaccessible: 404, unavailable: 502 }[result.status] ?? 502;
    return NextResponse.json({ status: result.status }, { status, headers: { "Cache-Control": "private, no-store" } });
  }
  const headers = new Headers({
    "Content-Type": "application/octet-stream",
    "Content-Disposition": result.response.headers.get("content-disposition") ?? "attachment; filename=field-drawing",
    "Cache-Control": "private, no-store, max-age=0",
    Pragma: "no-cache",
    "X-Content-Type-Options": "nosniff",
  });
  const length = result.response.headers.get("content-length");
  if (length && /^\d+$/.test(length)) headers.set("Content-Length", length);
  return new Response(result.response.body, { status: 200, headers });
}

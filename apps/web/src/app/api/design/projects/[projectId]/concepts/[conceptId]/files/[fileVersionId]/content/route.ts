import { NextResponse } from "next/server";

import { downloadDesignConceptFile, readCookie, SESSION_COOKIE } from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type RouteContext = { params: Promise<{ projectId: string; conceptId: string; fileVersionId: string }> };

export async function GET(request: Request, { params }: RouteContext) {
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401, headers: { "Cache-Control": "private, no-store" } });
  const { projectId, conceptId, fileVersionId } = await params;
  if (![projectId, conceptId, fileVersionId].every((id) => UUID.test(id))) return NextResponse.json({ status: "inaccessible" }, { status: 404 });
  const result = await downloadDesignConceptFile(handle, projectId, conceptId, fileVersionId);
  if (result.status !== "ready") {
    const status = { unauthenticated: 401, denied: 404, inaccessible: 404, unavailable: 502 }[result.status] ?? 502;
    return NextResponse.json({ status: result.status }, { status, headers: { "Cache-Control": "private, no-store" } });
  }
  const upstream = result.response;
  const disposition = upstream.headers.get("content-disposition");
  const contentType = upstream.headers.get("content-type");
  const length = upstream.headers.get("content-length");
  if (!disposition?.startsWith("inline;") || !contentType || !length || /[\r\n]/.test(disposition))
    return NextResponse.json({ status: "unavailable" }, { status: 502, headers: { "Cache-Control": "private, no-store" } });
  return new Response(upstream.body, { status: 200, headers: {
    "Content-Type": contentType,
    "Content-Length": length,
    "Content-Disposition": disposition,
    "Cache-Control": "private, no-store, max-age=0",
    Pragma: "no-cache",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "sandbox; default-src 'none'; frame-ancestors 'self'",
  } });
}

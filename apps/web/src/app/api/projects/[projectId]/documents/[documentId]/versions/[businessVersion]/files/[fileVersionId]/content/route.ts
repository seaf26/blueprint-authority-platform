import { NextResponse } from "next/server";

import { downloadProjectDocumentContent, readCookie, SESSION_COOKIE } from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VERSION = /^[1-9]\d*$/;
type RouteContext = {
  params: Promise<{ projectId: string; documentId: string; businessVersion: string; fileVersionId: string }>;
};

export async function GET(request: Request, { params }: RouteContext) {
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });

  const { projectId, documentId, businessVersion: rawVersion, fileVersionId } = await params;
  if (![projectId, documentId, fileVersionId].every((id) => UUID.test(id)) || !VERSION.test(rawVersion))
    return NextResponse.json({ status: "inaccessible" }, { status: 404 });
  const businessVersion = Number(rawVersion);
  if (!Number.isSafeInteger(businessVersion)) return NextResponse.json({ status: "inaccessible" }, { status: 404 });

  const result = await downloadProjectDocumentContent(handle, projectId, documentId, businessVersion, fileVersionId);
  if (result.status !== "ready") {
    const status = { unauthenticated: 401, denied: 403, inaccessible: 404, unavailable: 502 }[result.status] ?? 502;
    return NextResponse.json({ status: result.status }, { status });
  }

  const upstream = result.response;
  const disposition = upstream.headers.get("content-disposition");
  if (!disposition || /[\r\n]/.test(disposition))
    return NextResponse.json({ status: "unavailable" }, { status: 502 });

  return new Response(upstream.body, {
    status: 200,
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Disposition": disposition,
      "Cache-Control": "private, no-store, max-age=0",
      Pragma: "no-cache",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

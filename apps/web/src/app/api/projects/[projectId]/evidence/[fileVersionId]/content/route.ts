import { NextResponse } from "next/server";

import { downloadScopedEvidenceContent, readCookie, SESSION_COOKIE } from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VERSION = /^[1-9]\d{0,9}$/;
const RECORD_TYPE = /^[a-z][a-z0-9.-]{1,63}$/;
type RouteContext = { params: Promise<{ projectId: string; fileVersionId: string }> };

export async function GET(request: Request, { params }: RouteContext) {
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401, headers: { "Cache-Control": "private, no-store" } });

  const { projectId, fileVersionId } = await params;
  const query = new URL(request.url).searchParams;
  const keys = [...query.keys()].sort();
  if (![projectId, fileVersionId].every((id) => UUID.test(id)) ||
      (keys.join(",") !== "businessVersion,owningRecordId,owningRecordType" && keys.join(",") !== "businessVersion,contractId,owningRecordId,owningRecordType")) {
    return NextResponse.json({ status: "inaccessible" }, { status: 404, headers: { "Cache-Control": "private, no-store" } });
  }
  const owningRecordType = query.get("owningRecordType") ?? "";
  const owningRecordId = query.get("owningRecordId") ?? "";
  const rawVersion = query.get("businessVersion") ?? "";
  const contractId = query.get("contractId");
  if (!RECORD_TYPE.test(owningRecordType) || !UUID.test(owningRecordId) || !VERSION.test(rawVersion) || (contractId !== null && !UUID.test(contractId)))
    return NextResponse.json({ status: "inaccessible" }, { status: 404, headers: { "Cache-Control": "private, no-store" } });

  const businessVersion = Number(rawVersion);
  if (!Number.isSafeInteger(businessVersion) || businessVersion > 2147483647) return NextResponse.json({ status: "inaccessible" }, { status: 404, headers: { "Cache-Control": "private, no-store" } });
  const result = await downloadScopedEvidenceContent(handle, projectId, fileVersionId, owningRecordType, owningRecordId, businessVersion, contractId);
  if (result.status !== "ready") {
    const status = { unauthenticated: 401, denied: 403, inaccessible: 404, unavailable: 502 }[result.status] ?? 502;
    return NextResponse.json({ status: result.status }, { status, headers: { "Cache-Control": "private, no-store" } });
  }

  const disposition = result.response.headers.get("content-disposition");
  if (!disposition || /[\r\n]/.test(disposition))
    return NextResponse.json({ status: "unavailable" }, { status: 502, headers: { "Cache-Control": "private, no-store" } });
  const headers = new Headers({
    "Content-Type": "application/octet-stream",
    "Content-Disposition": disposition,
    "Cache-Control": "private, no-store, max-age=0",
    Pragma: "no-cache",
    "X-Content-Type-Options": "nosniff",
  });
  const length = result.response.headers.get("content-length");
  if (length && /^\d+$/.test(length)) headers.set("Content-Length", length);
  return new Response(result.response.body, { status: 200, headers });
}

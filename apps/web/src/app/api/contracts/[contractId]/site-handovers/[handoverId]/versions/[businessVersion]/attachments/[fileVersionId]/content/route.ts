import { NextResponse } from "next/server";

import { downloadContractSiteHandoverAttachment, readCookie, SESSION_COOKIE } from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Context = { params: Promise<{ contractId: string; handoverId: string; businessVersion: string; fileVersionId: string }> };

export async function GET(request: Request, { params }: Context) {
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { contractId, handoverId, businessVersion: versionText, fileVersionId } = await params;
  if (![contractId, handoverId, fileVersionId].every((id) => UUID.test(id)))
    return NextResponse.json({ status: "inaccessible" }, { status: 404 });
  if (!/^[1-9]\d{0,8}$/.test(versionText)) return NextResponse.json({ status: "inaccessible" }, { status: 404 });
  const result = await downloadContractSiteHandoverAttachment(handle, contractId, handoverId, Number(versionText), fileVersionId);
  if (result.status !== "ready") {
    const status = { unauthenticated: 401, denied: 403, inaccessible: 404, unavailable: 502 }[result.status] ?? 502;
    return NextResponse.json({ status: result.status }, { status, headers: { "Cache-Control": "private, no-store" } });
  }
  const headers = new Headers({
    "Content-Type": "application/octet-stream",
    "Content-Disposition": result.response.headers.get("content-disposition") ?? "attachment; filename=handover-evidence",
    "Cache-Control": "private, no-store, max-age=0",
    Pragma: "no-cache",
    "X-Content-Type-Options": "nosniff",
  });
  const length = result.response.headers.get("content-length");
  if (length && /^\d+$/.test(length)) headers.set("Content-Length", length);
  return new Response(result.response.body, { status: 200, headers });
}

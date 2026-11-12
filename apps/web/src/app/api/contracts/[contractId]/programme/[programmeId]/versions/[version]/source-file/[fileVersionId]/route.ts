import { NextResponse } from "next/server";

import { downloadContractProgrammeSource, readCookie, SESSION_COOKIE } from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VERSION = /^[1-9]\d*$/;

type RouteContext = { params: Promise<{ contractId: string; programmeId: string; version: string; fileVersionId: string }> };

export async function GET(request: Request, { params }: RouteContext) {
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { contractId, programmeId, version: rawVersion, fileVersionId } = await params;
  if (![contractId, programmeId, fileVersionId].every((id) => UUID.test(id)) || !VERSION.test(rawVersion)) return NextResponse.json({ status: "inaccessible" }, { status: 404 });
  const version = Number(rawVersion);
  if (!Number.isSafeInteger(version)) return NextResponse.json({ status: "inaccessible" }, { status: 404 });

  const result = await downloadContractProgrammeSource(handle, contractId, programmeId, version, fileVersionId);
  if (result.status !== "ready") {
    const status = { unauthenticated: 401, denied: 403, inaccessible: 404, unavailable: 502 }[result.status] ?? 502;
    return NextResponse.json({ status: result.status }, { status });
  }
  const disposition = result.response.headers.get("content-disposition");
  if (!disposition || /[\r\n]/.test(disposition)) return NextResponse.json({ status: "unavailable" }, { status: 502 });

  const headers = new Headers({
    "Content-Type": "application/octet-stream",
    "Content-Disposition": disposition,
    "Cache-Control": "private, no-store, max-age=0",
    Pragma: "no-cache",
    "X-Content-Type-Options": "nosniff",
  });
  const contentLength = result.response.headers.get("content-length");
  if (contentLength && /^\d+$/.test(contentLength)) headers.set("Content-Length", contentLength);

  return new Response(result.response.body, {
    status: 200,
    headers,
  });
}

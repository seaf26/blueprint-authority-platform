import { NextResponse } from "next/server";

import { readCookie, SESSION_COOKIE } from "@/server/auth/bff";
import { openStaffTaskFile } from "@/server/auth/site-staff-tasks";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Downloads one file of a staff task the person may see. Always as a download, never shown inline. */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ contractId: string; taskId: string; fileVersionId: string }> },
) {
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { contractId, taskId, fileVersionId } = await params;
  if (![contractId, taskId, fileVersionId].every((value) => UUID.test(value)))
    return NextResponse.json({ status: "inaccessible" }, { status: 404 });
  const result = await openStaffTaskFile(handle, contractId, taskId, fileVersionId);
  if (result.status !== "ready") {
    const status = { unauthenticated: 401, denied: 403, inaccessible: 404, unavailable: 502 }[result.status];
    return NextResponse.json({ status: result.status }, { status });
  }
  const headers: Record<string, string> = {
    "Content-Type": "application/octet-stream",
    "Content-Disposition": result.response.headers.get("content-disposition") ?? "attachment",
    "Cache-Control": "private, no-store, max-age=0",
    "X-Content-Type-Options": "nosniff",
  };
  const length = result.response.headers.get("content-length");
  if (length && /^\d+$/.test(length)) headers["Content-Length"] = length;
  return new Response(result.response.body, { status: 200, headers });
}

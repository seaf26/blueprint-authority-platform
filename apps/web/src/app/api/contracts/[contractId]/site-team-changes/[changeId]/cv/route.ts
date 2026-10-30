import { NextResponse } from "next/server";

import { downloadSiteTeamCv, readCookie, SESSION_COOKIE } from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export async function GET(request: Request, { params }: { params: Promise<{ contractId: string; changeId: string }> }) {
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { contractId, changeId } = await params;
  if (!UUID.test(contractId) || !UUID.test(changeId))
    return NextResponse.json({ status: "inaccessible" }, { status: 404 });
  const result = await downloadSiteTeamCv(handle, contractId, changeId);
  if (result.status !== "ready") {
    const status =
      ({ unauthenticated: 401, denied: 403, inaccessible: 404, unavailable: 502 } as Record<string, number>)[
        result.status
      ] ?? 502;
    return NextResponse.json({ status: result.status }, { status, headers: { "Cache-Control": "private, no-store" } });
  }
  return new NextResponse(result.bytes, {
    headers: {
      "Content-Type": result.contentType,
      "Content-Disposition": result.contentDisposition,
      "Cache-Control": "private, no-store, max-age=0",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

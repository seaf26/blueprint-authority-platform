import { NextResponse } from "next/server";

import { downloadSiteContractorDrawingDisputeEvidence, readCookie, SESSION_COOKIE } from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(
  request: Request,
  { params }: { params: Promise<{ contractId: string; disputeId: string; fileVersionId: string }> },
) {
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { contractId, disputeId, fileVersionId } = await params;
  if (![contractId, disputeId, fileVersionId].every((value) => UUID.test(value)))
    return NextResponse.json({ status: "inaccessible" }, { status: 404 });
  const result = await downloadSiteContractorDrawingDisputeEvidence(handle, contractId, disputeId, fileVersionId);
  if (result.status !== "ready") {
    const status = ({ unauthenticated: 401, denied: 403, inaccessible: 404, unavailable: 502 } as Record<string, number>)[result.status] ?? 502;
    return NextResponse.json({ status: result.status }, { status });
  }
  return new Response(result.response.body, {
    status: 200,
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Disposition": result.response.headers.get("content-disposition") ?? "attachment; filename=drawing-dispute-evidence",
      "Cache-Control": "private, no-store, max-age=0",
      Pragma: "no-cache",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

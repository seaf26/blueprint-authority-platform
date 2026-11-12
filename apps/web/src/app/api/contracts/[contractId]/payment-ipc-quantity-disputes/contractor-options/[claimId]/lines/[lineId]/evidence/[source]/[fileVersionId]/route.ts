import { NextResponse } from "next/server";

import { downloadContractorIpcDisputeOptionEvidence, readCookie, SESSION_COOKIE } from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: Request, { params }: { params: Promise<{ contractId: string; claimId: string; lineId: string; source: string; fileVersionId: string }> }) {
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { contractId, claimId, lineId, source, fileVersionId } = await params;
  if (![contractId, claimId, lineId, fileVersionId].every((value) => UUID.test(value)) ||
      !["contractor", "qs"].includes(source))
    return NextResponse.json({ status: "inaccessible" }, { status: 404 });

  const result = await downloadContractorIpcDisputeOptionEvidence(
    handle, contractId, claimId, lineId, source as "contractor" | "qs", fileVersionId,
  );
  if (result.status !== "ready") {
    const status = ({ unauthenticated: 401, denied: 403, inaccessible: 404, unavailable: 502 } as Record<string, number>)[result.status] ?? 502;
    return NextResponse.json({ status: result.status }, { status, headers: { "Cache-Control": "private, no-store" } });
  }
  const headers = new Headers({ "Cache-Control": "private, no-store, max-age=0", "Content-Type": "application/octet-stream", "X-Content-Type-Options": "nosniff" });
  for (const name of ["content-disposition", "content-length", "pragma"]) {
    const value = result.response.headers.get(name);
    if (value) headers.set(name, value);
  }
  return new Response(result.response.body, { status: 200, headers });
}

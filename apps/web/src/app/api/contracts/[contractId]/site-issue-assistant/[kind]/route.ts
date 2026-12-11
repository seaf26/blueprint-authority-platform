import { NextResponse } from "next/server";

import { readCookie, SESSION_COOKIE } from "@/server/auth/bff";
import { siteIssueAssistantAvailability } from "@/server/auth/site-assistant";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Spec 351: whether the RFI or NCR assistant is on for this engineer and contract. */
export async function GET(request: Request, { params }: { params: Promise<{ contractId: string; kind: string }> }) {
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { contractId, kind } = await params;
  if (!UUID.test(contractId) || (kind !== "rfi" && kind !== "ncr"))
    return NextResponse.json({ status: "inaccessible" }, { status: 404 });
  const result = await siteIssueAssistantAvailability(handle, kind, contractId);
  const status =
    ({ ready: 200, unauthenticated: 401, denied: 403, inaccessible: 404, unavailable: 502 } as Record<string, number>)[
      result.status
    ] ?? 502;
  return NextResponse.json(result, { status, headers: { "Cache-Control": "private, no-store" } });
}

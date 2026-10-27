import { NextResponse } from "next/server";

import { dailyProgressReport, readCookie, SESSION_COOKIE } from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Context = { params: Promise<{ contractId: string; reportId: string }> };

export async function GET(request: Request, { params }: Context) {
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { contractId, reportId } = await params;
  const projectId = new URL(request.url).searchParams.get("projectId") ?? "";
  if (![contractId, reportId, projectId].every((value) => UUID.test(value))) return NextResponse.json({ status: "inaccessible" }, { status: 404 });
  const result = await dailyProgressReport(handle, { projectId, contractId, reportId });
  const status = ({ ready: 200, unauthenticated: 401, inaccessible: 404, unavailable: 502 } as Record<string, number>)[result.status] ?? 502;
  return NextResponse.json(result, { status, headers: { "Cache-Control": "private, no-store" } });
}

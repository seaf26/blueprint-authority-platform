import { NextResponse } from "next/server";

import { projectSiteQualityDashboard, readCookie, SESSION_COOKIE } from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
type Context = { params: Promise<{ projectId: string }> };

export async function GET(request: Request, { params }: Context) {
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { projectId } = await params;
  const url = new URL(request.url);
  const from = url.searchParams.get("from") ?? "";
  const to = url.searchParams.get("to") ?? "";
  if (!UUID.test(projectId) || !DATE.test(from) || !DATE.test(to))
    return NextResponse.json({ status: "invalid" }, { status: 422, headers: { "Cache-Control": "private, no-store" } });
  const result = await projectSiteQualityDashboard(handle, projectId, from, to);
  const status = {
    ready: 200,
    unauthenticated: 401,
    denied: 403,
    inaccessible: 404,
    invalid: 422,
    unavailable: 502,
  }[result.status as "ready" | "unauthenticated" | "denied" | "inaccessible" | "invalid" | "unavailable"] ?? 502;
  return NextResponse.json(result, { status, headers: { "Cache-Control": "private, no-store" } });
}

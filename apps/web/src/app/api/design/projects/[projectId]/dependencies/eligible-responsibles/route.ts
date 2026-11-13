import { NextResponse } from "next/server";

import {
  projectDesignDependencyResponsibles,
  readCookie,
  SESSION_COOKIE,
} from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DISCIPLINES = new Set(["architectural", "structural", "mep", "low-current", "civil"]);
const PRIVATE_HEADERS = { "Cache-Control": "private, no-store, max-age=0" };
type RouteContext = { params: Promise<{ projectId: string }> };

export async function GET(request: Request, { params }: RouteContext) {
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401, headers: PRIVATE_HEADERS });

  const { projectId } = await params;
  const query = new URL(request.url).searchParams;
  const upstreamDiscipline = query.get("upstream_discipline");
  const blockedDiscipline = query.get("blocked_discipline");
  if (
    !UUID.test(projectId) || [...query.keys()].some((key) => !["upstream_discipline", "blocked_discipline"].includes(key)) ||
    !upstreamDiscipline || !blockedDiscipline || !DISCIPLINES.has(upstreamDiscipline) ||
    !DISCIPLINES.has(blockedDiscipline) || upstreamDiscipline === blockedDiscipline
  ) return NextResponse.json({ status: "invalid" }, { status: 422, headers: PRIVATE_HEADERS });

  const result = await projectDesignDependencyResponsibles(handle, {
    projectId,
    upstreamDiscipline,
    blockedDiscipline,
  });
  const status = { ready: 200, unauthenticated: 401, inaccessible: 404, unavailable: 502 }[result.status] ?? 502;
  return NextResponse.json(result, { status, headers: PRIVATE_HEADERS });
}

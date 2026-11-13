import { NextResponse } from "next/server";

import {
  closeProjectDesignDependency,
  readCookie,
  requestHasTrustedOrigin,
  requestHasValidCsrf,
  SESSION_COOKIE,
} from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PRIVATE_HEADERS = { "Cache-Control": "private, no-store, max-age=0" };
type RouteContext = { params: Promise<{ projectId: string; dependencyId: string }> };

export async function POST(request: Request, { params }: RouteContext) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request))
    return NextResponse.json({ status: "invalid" }, { status: 403, headers: PRIVATE_HEADERS });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401, headers: PRIVATE_HEADERS });

  const { projectId, dependencyId } = await params;
  if (!UUID.test(projectId) || !UUID.test(dependencyId))
    return NextResponse.json({ status: "inaccessible" }, { status: 404, headers: PRIVATE_HEADERS });
  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json"))
    return NextResponse.json({ status: "invalid" }, { status: 415, headers: PRIVATE_HEADERS });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ status: "invalid" }, { status: 422, headers: PRIVATE_HEADERS });
  }
  if (!body || typeof body !== "object" || Array.isArray(body))
    return NextResponse.json({ status: "invalid" }, { status: 422, headers: PRIVATE_HEADERS });

  const input = body as Record<string, unknown>;
  if (
    Object.keys(input).some((key) => !["command_id", "expected_record_version", "resolution"].includes(key)) ||
    typeof input.command_id !== "string" || !UUID.test(input.command_id) ||
    !Number.isSafeInteger(input.expected_record_version) || (input.expected_record_version as number) < 1 ||
    typeof input.resolution !== "string" || !input.resolution.trim() || input.resolution.length > 2000
  ) return NextResponse.json({ status: "invalid" }, { status: 422, headers: PRIVATE_HEADERS });

  const result = await closeProjectDesignDependency(handle, {
    projectId,
    dependencyId,
    commandId: input.command_id,
    expectedRecordVersion: input.expected_record_version as number,
    resolution: input.resolution,
  });
  const status = {
    closed: 200,
    unauthenticated: 401,
    forbidden: 403,
    inaccessible: 404,
    stale: 409,
    conflict: 409,
    invalid: 422,
    unavailable: 502,
  }[result.status] ?? 502;
  return NextResponse.json(result, { status, headers: PRIVATE_HEADERS });
}

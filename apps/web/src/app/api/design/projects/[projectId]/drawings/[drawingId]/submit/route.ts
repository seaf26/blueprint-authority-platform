import { NextResponse } from "next/server";

import {
  readCookie,
  requestHasTrustedOrigin,
  requestHasValidCsrf,
  SESSION_COOKIE,
  submitProjectDesignDrawingRevision,
} from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type RouteContext = { params: Promise<{ projectId: string; drawingId: string }> };

export async function POST(request: Request, { params }: RouteContext) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request))
    return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });

  const { projectId, drawingId } = await params;
  if (!UUID.test(projectId) || !UUID.test(drawingId))
    return NextResponse.json({ status: "inaccessible" }, { status: 404 });
  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json"))
    return NextResponse.json({ status: "invalid" }, { status: 415 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  }
  if (!body || typeof body !== "object" || Array.isArray(body))
    return NextResponse.json({ status: "invalid" }, { status: 422 });

  const input = body as Record<string, unknown>;
  if (
    Object.keys(input).some((key) => !["command_id", "revision_id", "business_version", "concurrency_version"].includes(key)) ||
    typeof input.command_id !== "string" || !UUID.test(input.command_id) ||
    typeof input.revision_id !== "string" || !UUID.test(input.revision_id) ||
    !Number.isSafeInteger(input.business_version) || (input.business_version as number) < 1 ||
    !Number.isSafeInteger(input.concurrency_version) || (input.concurrency_version as number) < 1
  ) {
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  }

  const result = await submitProjectDesignDrawingRevision(handle, {
    projectId,
    drawingId,
    revisionId: input.revision_id,
    commandId: input.command_id,
    businessVersion: input.business_version as number,
    concurrencyVersion: input.concurrency_version as number,
  });
  const status = {
    submitted: 201,
    replayed: 200,
    unauthenticated: 401,
    denied: 403,
    inaccessible: 404,
    conflict: 409,
    invalid: 422,
    "concept-gate-unconfigured": 422,
    "concept-approval-required": 422,
    unavailable: 502,
  }[result.status] ?? 502;
  return NextResponse.json({ status: result.status }, { status });
}

import { NextResponse } from "next/server";

import {
  readCookie,
  requestHasTrustedOrigin,
  requestHasValidCsrf,
  runTenderSetupCommand,
  SESSION_COOKIE,
  tenderSetupCriteriaVersions,
} from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const COMMAND_ID = /^[A-Za-z0-9._:-]{3,128}$/;
type RouteContext = { params: Promise<{ projectId: string; workFieldId: string }> };

export async function GET(request: Request, { params }: RouteContext) {
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { projectId, workFieldId } = await params;
  if (!UUID.test(projectId) || !UUID.test(workFieldId))
    return NextResponse.json({ status: "inaccessible" }, { status: 404 });
  const result = await tenderSetupCriteriaVersions(handle, projectId, workFieldId);
  const status =
    { ready: 200, unauthenticated: 401, denied: 403, inaccessible: 404, unavailable: 502 }[result.status] ?? 502;
  return NextResponse.json(result, { status });
}

export async function POST(request: Request, { params }: RouteContext) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request))
    return NextResponse.json({ status: "invalid" }, { status: 403 });
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { projectId, workFieldId } = await params;
  if (!UUID.test(projectId) || !UUID.test(workFieldId))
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
  const commandId = request.headers.get("Idempotency-Key");
  if (
    Object.keys(input).length !== 1 ||
    !("standard_document" in input) ||
    !input.standard_document ||
    typeof input.standard_document !== "object" ||
    Array.isArray(input.standard_document) ||
    Object.keys(input.standard_document).length === 0 ||
    !commandId ||
    !COMMAND_ID.test(commandId)
  )
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  const result = await runTenderSetupCommand(handle, {
    commandId,
    route: `/api/v1/projects/${encodeURIComponent(projectId)}/tender-work-fields/${encodeURIComponent(workFieldId)}/criteria-versions`,
    method: "POST",
    payload: { standard_document: input.standard_document as Record<string, unknown> },
  });
  const status =
    { saved: 201, unauthenticated: 401, denied: 403, inaccessible: 404, conflict: 409, invalid: 422, unavailable: 502 }[
      result.status
    ] ?? 502;
  return NextResponse.json(result, { status });
}
